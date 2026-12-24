// Savings labels: what the emergency fund still needs against its target, the
// savings pool's shares and notes, the savings advice's budget note, and the brokerage goals' help.
import { formatCurrency } from "@/lib/utils/format";

/** Whether advice to save an amount a month fits the budget (budgetFitOf), as every page words it. */
export function budgetFitNote(fit: { left: number; shortBy: number }): string {
  const { left, shortBy } = fit;
  if (left < 0)
    return `Doesn't fit your monthly budget, which is already ${formatCurrency(-left)} over your take-home pay.`;
  const budget = `your monthly budget, which leaves ${formatCurrency(left)} before savings goals`;
  return shortBy > 0
    ? `Doesn't fit ${budget}: ${formatCurrency(shortBy)} short.`
    : `Fits ${budget}.`;
}

export type EfundNeedKind = "unset" | "funded" | "short";

/** The emergency fund against its target: "unset" with $0 essentials (no
 *  target), "funded" at or past it to the cent, else "short". */
export function efundNeedKind(needed: number | null): EfundNeedKind {
  if (needed === null) return "unset";
  return needed <= 0.005 ? "funded" : "short";
}

/** The text colour of each kind. */
export const EFUND_NEED_TONE: Record<EfundNeedKind, string> = {
  unset: "text-muted",
  funded: "text-green-600",
  short: "text-red-600",
};

/** What the emergency fund still needs, as every savings card words it;
 *  `remaining` puts "remaining" after an amount. */
export function efundNeededLabel(
  needed: number | null,
  remaining = false,
): string {
  if (needed === null) return "Set essential expenses";
  if (efundNeedKind(needed) === "funded") return "Fully funded";
  return `${formatCurrency(needed)}${remaining ? " remaining" : ""}`;
}

/** The Total Saved card's fund line: it shows the fund with its self-loans
 *  repaid, so it says so while a loan is out. */
export function totalSavedEfundLabel(outstandingSelfLoans: number): string {
  return outstandingSelfLoans > 0
    ? "Emergency Fund (with repay)"
    : "Emergency Fund";
}

/** HelpTip for a brokerage goal's Withdrawal: the sale is its target plus
 *  the sale's capital-gains tax in its year (`saleForNet`, `yearGainsTax`). */
export const BROKERAGE_GOAL_WITHDRAWAL_HELP =
  "The goal's target plus the capital gains tax on the sale, so the goal gets its full target after tax. Less when the brokerage holds less.";

/** A % goal's share as the fund cards word it: of the pool left after the $ goals. */
export function poolShareLabel(share: number): string {
  return `${Math.round(share)}% of the pool after dollar goals`;
}

/** The notes the Savings page shows when the pool can't fill every goal as set. */
export function savingsPoolNotes(flags: {
  percentsOver100: boolean;
  dollarsOverSurplus: boolean;
}): string[] {
  return [
    ...(flags.dollarsOverSurplus
      ? [
          "The dollar goals take more than the pool, so the percent goals get $0.",
        ]
      : []),
    ...(flags.percentsOver100
      ? [
          "The percent goals add up to more than 100%, so each one's share is scaled down to fit.",
        ]
      : []),
  ];
}
