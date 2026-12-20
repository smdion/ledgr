import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { TRPCError } from "@trpc/server";
import { asc, eq, gte, lt } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { getHomeImprovements } from "@/server/data/home-improvements";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { computeHomeImpCumulative } from "@/lib/pure/net-worth/historical";
import {
  latestByCategory,
  resolveCategoryValues,
  type YearRow,
} from "@/lib/pure/investments/year-row-values";
import {
  filterAccountsForNextYear,
  buildAccountKeys,
  assembleNetWorthValues,
  computePortfolioTotal,
} from "@/lib/pure/investments/year-close";
import type { z } from "zod/v4";
import type { finalizeYearInput } from "@/lib/db/shapes/finalize-year-input";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
} from "@/lib/pure/investments/annual-rollups";
import { finalizeRothBasisForYear } from "@/server/services/accounts/roth-basis";
import { calendarYear } from "@/lib/utils/date";
import { loadYearCloseFigures } from "@/server/services/performance/year-close-figures";
import { stampPerformanceUpdated } from "@/server/services/performance/last-updated";
import { lockPerformanceYear } from "@/server/services/performance/performance-rollups";
import { finalizePortfolio } from "@/server/services/performance/finalize-portfolio";
import {
  finalizedAnnualFields,
  nextYearAccountRow,
  nextYearAnnualRow,
} from "@/lib/pure/investments/finalize-year";
import { yearEndSnapshot } from "@/lib/pure/investments/closing-figures";
import { portfolioByTaxLocationFrom } from "@/lib/pure/net-worth/tax-location";
import {
  getLastSnapshotRow,
  getSnapshotRows,
} from "@/server/data/snapshot-rows";
import { loadFiBasis } from "@/server/services/net-worth/fi-basis";
import { fiRecordOf } from "@/lib/pure/net-worth/recorded-fi-target";

export async function finalizePerformanceYear(
  ctx: { db: Db; scope: RequestScope },
  input: z.infer<typeof finalizeYearInput>,
) {
  const { year, overrides, figures } = input;
  const nextYear = year + 1;
  // Net Worth's live FI basis, read outside the transaction: its reads run in parallel.
  const settings = await ctx.db.select().from(schema.appSettings);
  const fi = fiRecordOf(await loadFiBasis(ctx.db, ctx.scope.asOf, settings));

  return await ctx.db.transaction(async (tx) => {
    // Guard: reject if year is already finalized, under both years' locks.
    for (const at of [year, nextYear]) await lockPerformanceYear(tx, at);
    const existingAnnualRows = await tx
      .select()
      .from(schema.annualPerformance)
      .where(eq(schema.annualPerformance.year, year));

    if (existingAnnualRows.some((r) => r.isFinalized)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Year ${year} is already finalized. Adjust its figures in the Performance table instead.`,
      });
    }

    // 1. Get all account_performance rows for this year
    const finalizedAccounts = await tx
      .select()
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.year, year));

    if (finalizedAccounts.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `No account performance data exists for year ${year}. Add account data before finalizing.`,
      });
    }

    // 2. Every earlier year's annual rows: each category's latest lifetime
    const prevAnnualRows = await tx
      .select()
      .from(schema.annualPerformance)
      .where(lt(schema.annualPerformance.year, year));
    const latestPrev = latestByCategory(prevAnnualRows);
    const overrideMap = new Map(overrides?.map((o) => [o.category, o]));

    const allPerfAccounts = await tx.select().from(schema.performanceAccounts);
    const finalizeLookups = buildPerfAccountLookups(allPerfAccounts);

    // 3. Compute rollups and persist finalized values for each category, then Portfolio
    // Categories derived from accountType (Brokerage, HSA, 401k/IRA), not parentCategory
    const accountCategories = Array.from(
      new Set(
        finalizedAccounts.map((a) => getEffectiveCategory(a, finalizeLookups)),
      ),
    );

    // First pass: each category's finalized values, which Portfolio adds
    const finalizedCatValues = new Map<string, YearRow>();
    for (const category of accountCategories) {
      const catAccounts = finalizedAccounts.filter(
        (a) => getEffectiveCategory(a, finalizeLookups) === category,
      );
      if (catAccounts.length === 0) continue;
      const prev = latestPrev.get(category);
      const own = existingAnnualRows.find((r) => r.category === category);
      const override = overrideMap.get(category);
      const row = resolveCategoryValues(catAccounts, override, prev, own);
      finalizedCatValues.set(category, row);

      // Upsert: a category can have account rows but no annual row
      // yet — an update alone would leave the year unfinalized.
      const catFields = finalizedAnnualFields(row);
      await tx
        .insert(schema.annualPerformance)
        .values({ year, category, ...catFields })
        .onConflictDoUpdate({
          target: [
            schema.annualPerformance.year,
            schema.annualPerformance.category,
          ],
          set: catFields,
        });
    }

    // Second pass: the Portfolio row, and category rows with no account rows
    await finalizePortfolio(
      tx,
      year,
      finalizedCatValues,
      existingAnnualRows,
      prevAnnualRows,
      overrideMap,
    );

    // 4a. Mark account_performance rows as finalized for this year
    await tx
      .update(schema.accountPerformance)
      .set({ isFinalized: true })
      .where(eq(schema.accountPerformance.year, year));

    // 4a-roth. Finalize this year's Roth basis rows and seed next year's, in
    // their own table (accountPerformance doesn't split a joint account per owner).
    await finalizeRothBasisForYear(tx, year);

    // 4b. Load existing next-year rows to merge (create missing accounts, skip existing)
    const existingNext = await tx
      .select()
      .from(schema.accountPerformance)
      .where(eq(schema.accountPerformance.year, nextYear));

    {
      // 5. Create next-year account_performance rows for active accounts that don't already exist
      const activeMasterIds = new Set(
        allPerfAccounts.filter((m) => m.isActive).map((m) => m.id),
      );
      const activeAccounts = filterAccountsForNextYear(
        finalizedAccounts,
        activeMasterIds,
      );

      const existingKeys = buildAccountKeys(existingNext);
      const missingAccounts = activeAccounts.filter(
        (a) =>
          !existingKeys.has(
            `${a.institution}:${a.accountLabel}:${a.ownerPersonId ?? ""}`,
          ),
      );

      if (missingAccounts.length > 0) {
        await tx
          .insert(schema.accountPerformance)
          .values(
            missingAccounts.map((a) =>
              nextYearAccountRow(a, allPerfAccounts, nextYear),
            ),
          );
      }

      // 6. Create next-year annual_performance category rollup rows (skip existing categories)
      // Re-read the now-finalized annual rows for accurate lifetime carry-forward
      const finalizedAnnualRows = await tx
        .select()
        .from(schema.annualPerformance)
        .where(eq(schema.annualPerformance.year, year));

      const existingAnnualNext = await tx
        .select()
        .from(schema.annualPerformance)
        .where(eq(schema.annualPerformance.year, nextYear));
      const existingAnnualCategories = new Set(
        existingAnnualNext.map((r) => r.category),
      );

      // Categories derived from accountType (consistent with getSummary grouping)
      const nextYearCategories = Array.from(
        new Set(
          activeAccounts.map((a) => getEffectiveCategory(a, finalizeLookups)),
        ),
      );
      nextYearCategories.push("Portfolio");

      for (const category of nextYearCategories) {
        if (existingAnnualCategories.has(category)) continue;

        await tx
          .insert(schema.annualPerformance)
          .values(
            nextYearAnnualRow(
              nextYear,
              category,
              activeAccounts,
              finalizeLookups,
              finalizedAnnualRows,
            ),
          );
      }
    }

    // 7. Create or update net_worth_annual row for the finalized year
    // Portfolio data comes from finalized account_performance; non-portfolio from app state

    const portfolioTotal = computePortfolioTotal(finalizedAccounts);

    const [homeImpItems, propTaxRows] = [
      // One query at a time on the transaction's connection.
      await getHomeImprovements(tx),
      await tx
        .select()
        .from(schema.propertyTaxes)
        .where(eq(schema.propertyTaxes.year, year)),
    ] as const;

    const yearEndDate = `${year}-12-31`;
    const now = await loadYearCloseFigures(tx, ctx.scope.asOf, year);
    const reviewed = { ...now, ...figures };
    const homeImprovements = computeHomeImpCumulative(homeImpItems, year);

    // At most one row: the table is unique by year.
    const propertyTaxes = toNumber(propTaxRows[0]?.taxAmount);

    const existingNW = await tx.select().from(schema.netWorthAnnual);
    const existingRow = existingNW.find(
      (r) => calendarYear(r.yearEndDate) === year,
    );

    const nwValues = assembleNetWorthValues({
      yearEndDate,
      grossIncome: figures
        ? toNumberOrNull(figures.grossIncome)
        : now.income.estimate,
      portfolioTotal,
      cash: toNumber(reviewed.cash),
      houseValue: toNumber(reviewed.houseValue),
      otherAssets: now.otherAssets,
      mortgageBalance: now.mortgageBalance,
      otherLiabilities: toNumber(reviewed.otherLiabilities),
      homeImprovements,
      propertyTaxes,
    });

    // portfolio_by_tax_location is stored now, because snapshots can be pruned later.
    const [onOrAfter] = await tx
      .select()
      .from(schema.portfolioSnapshots)
      .where(gte(schema.portfolioSnapshots.snapshotDate, yearEndDate))
      .orderBy(asc(schema.portfolioSnapshots.snapshotDate))
      .limit(1);
    const splitSnapshot = yearEndSnapshot(
      yearEndDate,
      await getLastSnapshotRow(tx, year),
      onOrAfter,
    );
    const snapAccounts = splitSnapshot
      ? await getSnapshotRows(tx, splitSnapshot.id)
      : [];
    const portfolioByTaxLocation = portfolioByTaxLocationFrom(snapAccounts);

    if (existingRow) {
      // Update existing row — preserve manual fields (AGI, taxes, etc.), update auto fields
      await tx
        .update(schema.netWorthAnnual)
        .set({ ...nwValues, ...fi, portfolioByTaxLocation })
        .where(eq(schema.netWorthAnnual.id, existingRow.id));
    } else {
      // Create new row — manual fields start as null/zero
      await tx.insert(schema.netWorthAnnual).values({
        ...nwValues,
        ...fi,
        combinedAgi: "0",
        portfolioByTaxLocation,
      });
    }

    await stampPerformanceUpdated(tx);
    return { ok: true, finalizedYear: year, createdYear: nextYear };
  }); // end transaction
}
