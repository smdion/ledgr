/** The asset side of each year-end row, shared by the Assets and Historical summaries and the
 *  year comparison: home improvements and other assets by year, and the year notes. */
import { asc } from "drizzle-orm";
import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { getHome } from "@/server/data/homes";
import { getExtraPayments, getMortgageLoans } from "@/server/data/mortgages";
import { getHomeImprovements } from "@/server/data/home-improvements";
import {
  resolveYearAssets,
  resolveCarryForwardAssetValue,
  computeHomeImpCumulative,
} from "@/lib/pure/net-worth/historical";
import type { zYearEndTargeting } from "@/lib/pure/net-worth/year-end-targeting.schema";
import { buildYearEnd } from "@/server/services/net-worth/year-end-history";
import { asOfYearRow } from "@/lib/pure/net-worth/as-of-year";
import type { RequestScope } from "@/server/data/request-scope";
import { loansFedBySimplefin } from "@/server/services/sync/loan-feed";
import {
  computeMortgageBalance,
  getActiveMortgageLoan,
} from "@/lib/pure/debts/mortgage-balance";
import { homeMarketValue } from "@/lib/pure/net-worth/home-value";
import { HOME_LOCAL_ID } from "@/lib/pure/sync/account-mapping";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { toNumber } from "@/lib/utils/numbers";
import { getActiveBudgetApi } from "@/lib/budget-api";

/** Each year-end row with its line-item assets, the items' rows and the notes by `year:field`. */
export async function loadYearAssets(
  db: Db,
  asOf: Date,
  targeting: z.output<typeof zYearEndTargeting>,
) {
  const [yearEnd, homeImprovements, otherAssets, noteRows] = await Promise.all([
    buildYearEnd(db, asOf, targeting),
    getHomeImprovements(db),
    db
      .select()
      .from(schema.otherAssetItems)
      .orderBy(
        asc(schema.otherAssetItems.year),
        asc(schema.otherAssetItems.id),
      ),
    db.select().from(schema.historicalNotes),
  ]);

  const notes: Record<string, string> = {};
  for (const n of noteRows) notes[`${n.year}:${n.field}`] = n.note;

  return {
    yearEnd,
    warnings: yearEnd.notes,
    years: yearEnd.rows.map((row) => ({
      row,
      assets: resolveYearAssets(row, homeImprovements, otherAssets),
    })),
    homeImprovements,
    otherAssets,
    notes,
  };
}

export async function computeAssetSummary(
  ctx: { db: Db; scope: RequestScope },
  input: z.output<typeof zYearEndTargeting>,
) {
  const [
    { years, homeImprovements, otherAssets, notes, warnings },
    apiConnections,
    home,
    mortgageLoans,
    mortgageExtras,
    allSettings,
  ] = await Promise.all([
    loadYearAssets(ctx.db, ctx.scope.asOf, input),
    ctx.db.select().from(schema.apiConnections),
    getHome(ctx.db),
    getMortgageLoans(ctx.db),
    getExtraPayments(ctx.db),
    ctx.db.select().from(schema.appSettings),
  ]);

  const activeBudgetApi = await getActiveBudgetApi(ctx.db);

  const conn = apiConnections.find((c) => c.service === activeBudgetApi);
  const mappings = conn?.accountMappings ?? [];
  const mappedAssetIds = new Set(
    mappings.flatMap((m) => (m.assetId != null ? [m.assetId] : [])),
  );

  const {
    cash: currentCash,
    cashEntered,
    source: cashSource,
  } = await getEffectiveCash(ctx.db, allSettings);

  const activeLoan = getActiveMortgageLoan(mortgageLoans);
  const houseValue = homeMarketValue(home);
  const mortgageBalance = computeMortgageBalance(
    mortgageLoans,
    mortgageExtras,
    ctx.scope.asOf,
  );

  const houseValueSynced =
    home !== null && mappings.some((m) => m.localId === HOME_LOCAL_ID);
  const mortgageFromFeed =
    activeLoan != null &&
    (await loansFedBySimplefin(ctx.db)).has(activeLoan.id);
  const mortgageSynced =
    mortgageFromFeed ||
    (activeLoan
      ? mappings.some(
          (m) => m.loanId === activeLoan.id && m.loanMapType === "loanBalance",
        )
      : false);

  const currentYear = ctx.scope.asOf.getFullYear();

  // Current year other asset items (carry-forward: latest value per name where year <= target)
  const uniqueAssetNames = Array.from(new Set(otherAssets.map((a) => a.name)));
  const currentOtherAssetItems: Array<{
    id: number;
    name: string;
    value: number;
    note: string | null;
    synced: boolean;
    yearRecorded: number;
  }> = [];
  for (const name of uniqueAssetNames) {
    const resolved = resolveCarryForwardAssetValue(
      otherAssets,
      name,
      currentYear,
    );
    if (resolved) {
      currentOtherAssetItems.push({
        id: resolved.id!,
        name,
        value: resolved.value,
        note: resolved.note,
        synced: mappedAssetIds.has(resolved.id!),
        yearRecorded: resolved.yearRecorded,
      });
    }
  }

  const history = years.map(({ row, assets }) => ({
    year: row.year,
    isCurrent: row.isCurrent,
    cash: row.cash,
    houseValue: row.houseValue,
    homeImprovements: row.homeImprovements,
    homeImprovementItems: assets.homeImprovementItems,
    otherAssets: assets.otherAssets,
    otherAssetItems: assets.otherAssetItems,
    mortgageBalance: row.mortgageBalance,
    totalAssets: row.cash + row.houseValue + assets.otherAssets,
  }));

  const latestHistory = asOfYearRow(history, currentYear);
  const otherAssetsTotal = currentOtherAssetItems.reduce(
    (s, i) => s + i.value,
    0,
  );

  // A house "exists" with a home, a mortgage loan or home improvements entered.
  const hasHouse = home !== null || !!activeLoan || homeImprovements.length > 0;

  return {
    current: {
      cash: currentCash,
      cashEntered,
      cashSource,
      // Null, a dash, with no home entered. The total counts it as $0.
      houseValue: home && houseValue,
      houseValueSynced,
      mortgageBalance,
      mortgageSynced,
      mortgageFromFeed,
      houseEquity: home && houseValue - mortgageBalance,
      // Improvements need no snapshot: with no row for today, the items to date
      homeImprovements: latestHistory
        ? latestHistory.homeImprovements
        : computeHomeImpCumulative(homeImprovements, currentYear),
      otherAssetsTotal,
      otherAssetItems: currentOtherAssetItems,
      totalAssets: currentCash + houseValue + otherAssetsTotal,
      activeLoanName: activeLoan?.name ?? null,
      activeBudgetApi,
      hasHouse,
    },
    history,
    homeImprovements: homeImprovements.map((hi) => ({
      id: hi.id,
      year: hi.year,
      description: hi.description,
      cost: toNumber(hi.cost),
      note: hi.note,
    })),
    notes,
    warnings,
  };
}
