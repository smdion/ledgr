import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { TRPCError } from "@trpc/server";
import { asc, eq, gte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { getHomeImprovements } from "@/server/data/home-improvements";
import { getNetWorthRowOfYear } from "@/server/data/net-worth-rows";
import {
  getAccountRowsOfYear,
  getAnnualRowsBefore,
  getAnnualRowsOfYear,
} from "@/server/data/performance-rows";
import { listAppSettings } from "@/server/data/settings";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { computeHomeImpCumulative } from "@/lib/pure/net-worth/historical";
import {
  latestByCategory,
  resolveCategoryValues,
  type YearRow,
} from "@/lib/pure/investments/year-row-values";
import {
  filterAccountsForNextYear,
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
import { loadYearCloseFigures } from "@/server/services/performance/year-close-figures";
import {
  loadYearCloseRecord,
  saveYearCloseRecord,
} from "@/server/services/performance/year-close-record";
import { stampPerformanceUpdated } from "@/server/services/performance/last-updated";
import {
  captureYearRollups,
  syncYearRollups,
} from "@/server/services/performance/performance-rollups";
import {
  beginNextYear,
  lockOpenYears,
  makeYearRecords,
} from "@/server/services/performance/year-records";
import { finalizePortfolio } from "@/server/services/performance/finalize-portfolio";
import { finalizedAnnualFields } from "@/lib/pure/investments/finalize-year";
import { newYearRecord } from "@/lib/pure/investments/year-records";
import { calendarYear } from "@/lib/utils/date";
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
  const { year, figures } = input;
  const nextYear = year + 1;
  // Net Worth's live FI basis, read outside the transaction: its reads run in parallel.
  const settings = await listAppSettings(ctx.db);
  const fi = fiRecordOf(await loadFiBasis(ctx.db, ctx.scope.asOf, settings));
  const record = await loadYearCloseRecord(ctx, year);

  return await ctx.db.transaction(async (tx) => {
    // Guard: reject if year is already finalized, under both years' locks.
    const openYears = await lockOpenYears(tx, calendarYear(ctx.scope.today), [
      year,
      nextYear,
    ]);
    if ((await getAnnualRowsOfYear(tx, year)).some((r) => r.isFinalized)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `Year ${year} is already finalized. Adjust its figures in the Performance table instead.`,
      });
    }

    // 1. Every account the year's last snapshot lists is in the year before it closes
    await makeYearRecords(
      tx,
      openYears.filter((y) => y <= year),
    );
    const existingAnnualRows = await getAnnualRowsOfYear(tx, year);
    const finalizedAccounts = await getAccountRowsOfYear(tx, year);

    if (finalizedAccounts.length === 0) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `No account has a record for ${year}. Save a snapshot dated in ${year} on the Portfolio page first.`,
      });
    }

    // 2. Every earlier year's annual rows: each category's latest lifetime
    const prevAnnualRows = await getAnnualRowsBefore(tx, year);
    const latestPrev = latestByCategory(prevAnnualRows);

    const allPerfAccounts = await listPerformanceAccounts(tx);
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
      const row = resolveCategoryValues(catAccounts, prev, own);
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
    );

    // 4a. Mark account_performance rows as finalized for this year, their money whole through its end
    await tx
      .update(schema.accountPerformance)
      .set({ isFinalized: true, figuresThrough: `${year}-12-31` })
      .where(eq(schema.accountPerformance.year, year));

    // 4a-roth. Finalize this year's Roth basis rows and seed next year's, in
    // their own table (accountPerformance doesn't split a joint account per owner).
    await finalizeRothBasisForYear(tx, year);

    // 5. Next year: a record for each active account a snapshot hasn't already given one, then every
    // record begins at this year's ending balance.
    const nextRollups = await captureYearRollups(tx, nextYear);
    const started = new Set(
      (await getAccountRowsOfYear(tx, nextYear)).map(
        (r) => r.performanceAccountId,
      ),
    );
    const missing = filterAccountsForNextYear(
      finalizedAccounts,
      new Set(allPerfAccounts.filter((m) => m.isActive).map((m) => m.id)),
    ).filter((a) => !started.has(a.performanceAccountId));
    if (missing.length > 0)
      await tx.insert(schema.accountPerformance).values(
        missing.map((a) => {
          const balance = toNumber(a.endingBalance);
          const parentCategory =
            finalizeLookups.get(a.performanceAccountId)?.parentCategory ??
            a.parentCategory;
          return newYearRecord({ ...a, parentCategory }, nextYear, {
            beginning: balance,
            ending: balance,
          });
        }),
      );
    await syncYearRollups(tx, nextRollups);
    await beginNextYear(tx, year);

    // 6. Create or update net_worth_annual row for the finalized year
    // Portfolio data comes from finalized account_performance; non-portfolio from app state
    const portfolioTotal = computePortfolioTotal(finalizedAccounts);

    const homeImpItems = await getHomeImprovements(tx);
    const propTaxRows = await tx
      .select()
      .from(schema.propertyTaxes)
      .where(eq(schema.propertyTaxes.year, year));

    const yearEndDate = `${year}-12-31`;
    const now = await loadYearCloseFigures(tx, ctx.scope.asOf, year);
    const reviewed = { ...now, ...figures };
    const homeImprovements = computeHomeImpCumulative(homeImpItems, year);

    // At most one row: the table is unique by year.
    const propertyTaxes = toNumber(propTaxRows[0]?.taxAmount);

    const existingRow = await getNetWorthRowOfYear(tx, year);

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
      await getLastSnapshotRow(tx, yearEndDate),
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
      await tx.insert(schema.netWorthAnnual).values({
        ...nwValues,
        ...fi,
        combinedAgi: "0",
        portfolioByTaxLocation,
      });
    }

    await saveYearCloseRecord(tx, year, ctx.scope.today, record);
    await stampPerformanceUpdated(tx);
    return { ok: true, finalizedYear: year, createdYear: nextYear };
  }); // end transaction
}
