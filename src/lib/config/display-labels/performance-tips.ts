// The Performance page's tips and its category tabs' hover text, apart from the display-labels
// index so the other pages don't bundle them.
import { COST_KINDS } from "@/lib/config/performance-help";
import {
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_BROKERAGE,
  PERF_CATEGORY_DEFAULT,
  PERF_CATEGORY_HSA,
  PERF_CATEGORY_RETIREMENT,
} from "./performance";

/** What each category tab covers, shown on hover. */
export const PERFORMANCE_CATEGORY_HELP: Record<string, string> = {
  [PERF_CATEGORY_DEFAULT]: "401k, 403b, and IRA accounts",
  [PERF_CATEGORY_HSA]: "Health Savings Accounts",
  [PERF_CATEGORY_BROKERAGE]: "Taxable brokerage and ESPP accounts",
  [PERF_CATEGORY_RETIREMENT]:
    "All accounts with a retirement goal, each by its own category, whatever its type",
  [PERF_CATEGORY_ALL]: "Grand total across all investment accounts",
};

/** The performance table's column tips. */
export const PERFORMANCE_TABLE_TIPS = {
  employerMatch:
    "Employer contributions matched during the year. For ESPP accounts this is the purchase discount — not a cash contribution, but tracked here for consistency.",
  distributions:
    "Withdrawals or money taken out of accounts during the year. For ESPP this includes dividends kept in the ESPP account rather than wired out.",
  rollovers:
    "Internal transfers between accounts. Positive = money rolled in, negative = money rolled out. For ESPP, negative rollovers are share sale proceeds wired to the brokerage. Should net to zero across all accounts.",
  fees: `${COST_KINDS.accountFees.label}: ${COST_KINDS.accountFees.help} ${COST_KINDS.fundCosts.label} (expense ratios) aren't here — they're inside the funds' prices and already in Gain/Loss; see Benchmarks.`,
  gainLoss:
    "Change in value after contributions, distributions, and fees. For ESPP accounts, this measures against the full market value at purchase — since shares are bought at a discount, your loss relative to what you actually paid is smaller than this figure alone shows.",
  ending:
    "Balance based on tracked performance data. For in-progress years this may lag behind the Investment Value (which uses the latest snapshot).",
  costBasis:
    "What you paid for the holdings. Only gains above it are taxed as capital gains when you sell. For an ESPP, enter the discounted price you paid, not the market value: the discount is taxed as pay. Blank for accounts that don't track cost basis (Retirement, HSA).",
  contributionBasis:
    "Roth contribution/rollover basis, per (account, owner, year) — always penalty-free and tax-free. Blank for accounts that don't track Roth basis (HSA, brokerage). Edit on the current year to update Tax buckets & basis too — same underlying figure.",
  conversionBasis:
    "Roth conversion basis — tax-free, but counted as locked until 59½ (Ledgr doesn't track the five-year clocks). See Tax buckets & basis for the accessible-now/locked split.",
  unrealized:
    "Ending balance minus cost basis: the capital gain if sold. A year's total leaves out an account with no cost basis entered. For an ESPP, this includes the discount, which is taxed as pay, so the capital gain is smaller.",
  return:
    "Gain/Loss divided by the money invested on average: the start balance plus half of what moved in or out. That fits when money moves evenly through the year. It can be off when a large amount moved early or late in the year.",
};

/** The Performance page's other tips. */
export const PERFORMANCE_TIPS = {
  basisToggle:
    "Show cost/Roth basis columns in the table below — hidden by default.",
  realizedVsAssumed:
    "Your actual yearly return on all investments (this page's All accounts return) next to the return your projections assume for the primary person's age that year: the active retirement profile's growth rate. Both compound into one yearly figure over the same years. Display only — projections keep their own assumptions.",
  portfolioValue:
    "What all your investments are worth in the latest snapshot. This may differ from the performance table's Ending balance, which reflects the last time performance data was manually updated.",
  lifetimeGains:
    "Total investment growth (or loss) across all years, separate from your contributions",
  cumulativeReturn:
    "Total percentage growth across the selected years, chain-linked from each year's return.",
};

const AVERAGE_CAPITAL =
  "the year's average invested money (start balance plus half its net flows)";
/** Why a year's return is missing, or can't be relied on, as its Return cell's note says. */
export const RETURN_CAPITAL_NOTES = {
  zeroCapital: `No return: ${AVERAGE_CAPITAL} is zero.`,
  belowZeroCapital: `Large withdrawals make this % unreliable: ${AVERAGE_CAPITAL} is below zero.`,
} as const;

/** The Performance page's warning when its account totals and the snapshot's differ; each
 *  amount as the page writes it. */
export const BALANCE_MISMATCH_LABEL = "Balance mismatch:";
export const balanceMismatchSays = (
  performanceTotal: string,
  snapshotTotal: string,
  gap: string,
) =>
  `Performance account totals (${performanceTotal}) differ from portfolio snapshot (${snapshotTotal}) by ${gap}. Check that ending balances and snapshot values are consistent.`;

const UNSPLIT_REASONS = {
  noAccounts: "the year has no account rows to split it by",
  accountsDiffer: "the year's accounts don't add up to its category totals",
} as const;
/** A year the Retirement rollup leaves out, and why. */
export type UnsplitYear = {
  year: number;
  reason: keyof typeof UNSPLIT_REASONS;
};

/** Why the Retirement rollup has no figure for `years`, as its tab's note says:
 *  one sentence per reason. */
export const retirementUnsplitSays = (years: readonly UnsplitYear[]) =>
  Object.entries(UNSPLIT_REASONS)
    .map(([reason, why]) => ({
      why,
      named: years.filter((y) => y.reason === reason).map((y) => y.year),
    }))
    .filter(({ named }) => named.length > 0)
    .map(
      ({ why, named }) =>
        `No Retirement figure for ${named.join(", ")}: a category total there can hold an account outside Retirement, and ${why}.`,
    )
    .join(" ");
