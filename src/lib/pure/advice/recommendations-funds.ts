/**
 * Tax-loss-harvesting and cheaper-fund recommendations — adapters over the
 * findings judged once in lib/pure/investments/fund-findings.ts. Only maps fields.
 */
import type {
  CheaperFundFinding,
  HarvestFinding,
} from "@/lib/pure/investments/fund-findings";
import type { Recommendation } from "@/lib/pure/advice/recommendations";
import { LOW_COST_EXPENSE_RATIO } from "@/lib/config/milestones";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";

export function recommendationsFromFunds(args: {
  harvest: readonly HarvestFinding[];
  cheaper: readonly CheaperFundFinding[];
}): Recommendation[] {
  const byAccount = new Map<number, HarvestFinding[]>();
  for (const f of args.harvest)
    byAccount.set(f.simplefinAccountId, [
      ...(byAccount.get(f.simplefinAccountId) ?? []),
      f,
    ]);
  return [
    ...[...byAccount.entries()].map(([id, fs]): Recommendation => {
      const total = sumBy(fs, (f) => f.loss);
      return {
        id: `harvest:${id}`,
        area: "investing",
        urgency: "soon",
        title: `Tax-loss harvesting in ${fs[0]!.accountLabel}`,
        action: `Harvest about ${formatCurrency(total, 0)} of losses in ${fs[0]!.accountLabel}: ${fs.map((f) => f.fund).join(", ")}`,
        context:
          "Sell and buy a similar, not substantially identical fund. Wash-sale rule: buying the same fund within 30 days before or after the sale, in any account (a spouse's too), delays the loss, which is added to the new shares' cost. Bought in an IRA it is lost, and a 401(k) may be treated the same.",
        impact: { kind: "oneTime", amount: total },
        focus: { topic: "holdings" },
        source: "ledgr",
      };
    }),
    ...args.cheaper.map((f): Recommendation => ({
      id: `cheaperFund:${f.simplefinAccountId}:${f.securityId}`,
      area: "investing",
      urgency: "soon",
      title: `Cheaper equivalent for ${f.fund}`,
      action: `Swap ${f.fund} (${formatPercent(f.expenseRatio, 2)} a year) in ${f.accountLabel} for a low-cost index fund like ${f.proxyLabel}`,
      context: `Saves about ${formatCurrency(f.yearlySaving, 0)} a year, counted down to a ${formatPercent(LOW_COST_EXPENSE_RATIO, 2)} expense ratio (the fund's yearly cost).${saleNote(f.sale)}`,
      impact: { kind: "perYear", amount: f.yearlySaving },
      focus: { topic: "holdings" },
      source: "ledgr",
    })),
  ];
}

/** The tax side of a swap: nothing outside a taxable account. */
function saleNote(sale: CheaperFundFinding["sale"]): string {
  if (!sale.taxable) return "";
  if (sale.gain === null)
    return " Ledgr has no cost for it, so the gain a sale realizes is unknown.";
  return sale.gain > 0
    ? ` Selling here realizes about ${formatCurrency(sale.gain, 0)} of gain; its tax can outweigh the saving, so new money can buy the cheaper fund instead.`
    : " Selling here realizes a loss, not a gain.";
}
