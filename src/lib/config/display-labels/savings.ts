// Savings labels: what the emergency fund still needs against its target, the
// savings pool's shares and notes, the savings advice's budget note, the brokerage goals' help
// and the Savings page's tips.
import { formatCurrency } from "@/lib/utils/format";

/** What "money left" leaves out (`computeLiveMaxMonthlyFunding`): it can read too high. */
const UNBUDGETED_CONTRIBUTION_CAVEAT =
  "A contribution you pay from the bank with no budget line isn't counted.";

/** Whether advice to save an amount a month fits the budget (budgetFitOf), as every page words it. */
export function budgetFitNote(fit: { left: number; shortBy: number }): string {
  const { left, shortBy } = fit;
  if (left < 0)
    return `Doesn't fit your monthly budget, which is already ${formatCurrency(-left)} over your take-home pay.`;
  const budget = `your monthly budget, which leaves ${formatCurrency(left)} before savings goals`;
  return shortBy > 0
    ? `Doesn't fit ${budget}: ${formatCurrency(shortBy)} short.`
    : `Fits ${budget}. ${UNBUDGETED_CONTRIBUTION_CAVEAT}`;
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

/** The Brokerage page's goal and planned-event tips. */
export const BROKERAGE_GOAL_TIPS = {
  goals:
    "Goals funded by your brokerage (after-tax) investment account. Unlike sinking funds held in cash, these grow with the market and withdrawals are subject to capital gains tax on the gains portion.",
  totalCommitments:
    "Sum of all active goal target amounts — total brokerage funds earmarked for future withdrawals",
  plannedEvents:
    "Unlike goals (which set a target and let the engine decide if it's funded), planned events directly add or remove dollars in a specific year.",
};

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

/** The Savings page's tips. */
export const SAVINGS_TIPS = {
  fundBalance:
    "The fund's recorded balance: the money in it now. Money lent out as a self-loan has already left it.",
  stillNeeded:
    "How much more you need to save to reach your target months of coverage, after subtracting outstanding self-loan repayment from the target. Pending reimbursements are shown separately below for reference.",
  monthlyAllocated:
    "Everything set to go into your savings funds each month, the emergency fund included",
  monthsCovered:
    "How many months of essential expenses your emergency fund can cover",
  planPool: "Take-home pay minus budget spending — what savings goals can use.",
};
