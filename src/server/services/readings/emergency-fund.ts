/** The emergency fund reading, over the Savings page's summary and projections, the Net Worth
 *  page's cash and Tax Buckets' latest snapshot: the same calls those pages make, read once. */
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { listAppSettings } from "@/server/data/settings";
import { log } from "@/lib/logger";
import {
  DEFAULT_SAVINGS_PROJECTION_YEARS,
  SK_SAVINGS_PROJECTION_YEARS,
} from "@/lib/constants/settings-keys";
import { emergencyFundReadingOf } from "@/lib/pure/savings/emergency-fund-reading";
import {
  GOAL_YEARS_AHEAD,
  goalStandingsOf,
  poolByYearOf,
} from "@/lib/pure/savings/goal-projections";
import { calendarYear, parseLocalDateOnly } from "@/lib/utils/date";
import { storedInteger } from "@/lib/utils/stored-integer";
import { activePoolInputs } from "@/server/services/savings/monthly-left";
import { computeSavingsSummary } from "@/server/services/savings/summary";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import {
  loadTaxBuckets,
  taxBucketView,
} from "@/server/services/tax/tax-bucket-breakdown";

const NO_PAY_GROWTH =
  "Ledgr couldn't work out the paycheck, so the savings goals' months and status count no pay raises.";

/** With no column sent, the summary reads the saved emergency fund column, as the pages do. */
export async function emergencyFundReading(ctx: {
  db: Db;
  scope: RequestScope;
}) {
  // A paycheck Ledgr can't price leaves the goals with no pay growth, as on the pages.
  const [[summary, settings, buckets], [priced]] = await Promise.all([
    Promise.all([
      computeSavingsSummary(ctx, undefined),
      ctx.scope.load(listAppSettings),
      loadTaxBuckets(ctx.db, ctx.scope.asOf),
    ]),
    Promise.allSettled([activePoolInputs(ctx)]),
  ]);
  const pool = priced.status === "fulfilled" ? priced.value : null;
  if (priced.status === "rejected")
    log("warn", "emergency_fund_pool_failed", { error: String(priced.reason) });
  const cash = await getEffectiveCash(ctx.db, settings);
  const page = taxBucketView(buckets);
  const { today } = ctx.scope;
  const poolByYear = poolByYearOf(
    pool?.paycheckData,
    pool?.maxMonthlyFunding ?? null,
    pool?.budgetMonthlyTotal ?? null,
    { startYear: calendarYear(today), projectionYears: GOAL_YEARS_AHEAD },
  );
  const savedYears = settings.find(
    (s) => s.key === SK_SAVINGS_PROJECTION_YEARS,
  )?.value;
  return emergencyFundReadingOf({
    efund: summary.efund,
    efundColumn: summary.budgetTierLabels[summary.efundTierIndex] ?? null,
    savings: summary.savings,
    goalStandings: goalStandingsOf(
      summary,
      poolByYear,
      parseLocalDateOnly(today),
      storedInteger(savedYears, DEFAULT_SAVINGS_PROJECTION_YEARS),
    ),
    emergencyGoalId: summary.goals.find((g) => g.isEmergencyFund)?.id ?? null,
    cash: {
      amount: enteredCash(cash),
      source: cash.source,
      cacheAgeDays: cash.cacheAgeDays,
    },
    retirementAccounts: page.accounts,
    byParent: buckets.breakdown.portfolioByTaxTypeByParentCat,
    snapshotDate: buckets.snapshotData?.snapshot.snapshotDate ?? null,
    notes: [
      ...page.unknownTypeNotes,
      ...page.ownerNotes,
      ...page.basisNotes,
      ...(priced.status === "rejected" ? [NO_PAY_GROWTH] : []),
    ],
  });
}
