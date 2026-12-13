/** The emergency fund reading, over the Savings page's summary, the Net Worth page's cash and
 *  Tax Buckets' latest snapshot: the same calls those pages make, read once. */
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { emergencyFundReadingOf } from "@/lib/pure/savings/emergency-fund-reading";
import { computeSavingsSummary } from "@/server/services/savings/summary";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import {
  loadTaxBuckets,
  taxBucketView,
} from "@/server/services/tax/tax-bucket-breakdown";

/** With no column sent, the summary reads the saved emergency fund column, as the pages do. */
export async function emergencyFundReading(ctx: {
  db: Db;
  scope: RequestScope;
}) {
  const [summary, settings, buckets] = await Promise.all([
    computeSavingsSummary(ctx, undefined),
    ctx.db.select().from(schema.appSettings),
    loadTaxBuckets(ctx.db, ctx.scope.asOf),
  ]);
  const cash = await getEffectiveCash(ctx.db, settings);
  const page = taxBucketView(buckets);
  return emergencyFundReadingOf({
    efund: summary.efund,
    efundColumn: summary.budgetTierLabels[summary.efundTierIndex] ?? null,
    savings: summary.savings,
    emergencyGoalId:
      summary.goals.find((g) => g.isActive && g.isEmergencyFund)?.id ?? null,
    cash: {
      amount: cash.cash,
      source: cash.source,
      cacheAgeDays: cash.cacheAgeDays,
    },
    retirementAccounts: page.accounts,
    byParent: buckets.breakdown.portfolioByTaxTypeByParentCat,
    snapshotDate: buckets.snapshotData?.snapshot.snapshotDate ?? null,
    notes: [...page.unknownTypeNotes, ...page.ownerNotes, ...page.basisNotes],
  });
}
