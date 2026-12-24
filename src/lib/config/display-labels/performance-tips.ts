// The Performance page's tips and its category tabs' hover text, apart from the display-labels
// index so the other pages don't bundle them.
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
    "Internal transfers between accounts. Positive = money rolled in, negative = money rolled out. For ESPP, negative rollovers are share sale proceeds wired to the brokerage. Should net to zero at Portfolio level.",
  gainLoss:
    "Change in value after contributions, distributions, and fees. For ESPP accounts, this measures against the full market value at purchase — since shares are bought at a discount, your loss relative to what you actually paid is smaller than this figure alone shows.",
  ending:
    "Balance based on tracked performance data. For in-progress years this may lag behind the Portfolio Value (which uses the latest snapshot).",
  costBasis:
    "Cumulative contributions — your original invested dollars. Only gains above basis are taxable on withdrawal. Blank for accounts that don't track cost basis (Retirement, HSA).",
  contributionBasis:
    "Roth contribution/rollover basis, per (account, owner, year) — always penalty-free and tax-free. Blank for accounts that don't track Roth basis (HSA, brokerage). Edit on the current year to update Tax buckets & basis too — same underlying figure.",
  conversionBasis:
    "Roth conversion basis — tax-free, but penalty-free only once its own 5-year clock has passed. See Tax buckets & basis for the accessible-now/locked split.",
  unrealized:
    "Ending balance minus cost basis — the portion subject to capital gains tax if sold.",
  return:
    "Annual rate of return calculated from gains relative to average invested balance",
};

/** The Performance page's other tips. */
export const PERFORMANCE_TIPS = {
  basisToggle:
    "Show cost/Roth basis columns in the table below — hidden by default.",
  realizedVsAssumed:
    "Your actual yearly return on all investments (this page's All accounts return) next to the return your projections assume for the primary person's age that year: the active retirement profile's growth rate. Both compound into one yearly figure over the same years. Display only — projections keep their own assumptions.",
  portfolioValue:
    "Current portfolio total from the latest snapshot. This may differ from the performance table's Ending balance, which reflects the last time performance data was manually updated.",
  lifetimeGains:
    "Total investment growth (or loss) across all years, separate from your contributions",
  cumulativeReturn:
    "Total percentage growth across the selected years, chain-linked from each year's return.",
};
