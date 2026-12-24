// Performance labels: the performance page's categories, their order and
// rollups, the cash-basis Gain/Loss and the page's tips.

/**
 * Performance display category config — maps account types to performance page groupings.
 * "401k/IRA" covers 401k, 403b, and IRA accounts.
 */
const PERF_CATEGORY_MAP: Record<string, string> = {
  brokerage: "Brokerage",
  hsa: "HSA",
};

/** Default performance category for account types not in PERF_CATEGORY_MAP. */
export const PERF_CATEGORY_DEFAULT = "401k/IRA";

/** Performance category for brokerage accounts. */
export const PERF_CATEGORY_BROKERAGE = "Brokerage";

/** Performance category for HSA accounts. */
export const PERF_CATEGORY_HSA = "HSA";

/** Performance category for every account combined; stored as "Portfolio". */
export const PERF_CATEGORY_ALL = "Portfolio";

/** A performance category's tab name, where it isn't the category itself. */
export const PERFORMANCE_TAB_LABEL: Partial<Record<string, string>> = {
  [PERF_CATEGORY_ALL]: "All accounts",
};

/** Performance category for the combined Retirement rollup. */
export const PERF_CATEGORY_RETIREMENT = "Retirement";

/** Canonical display order for performance categories (tabs, the closing review, etc.). */
export const PERF_CATEGORY_DISPLAY_ORDER = [
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
  PERF_CATEGORY_DEFAULT,
  PERF_CATEGORY_BROKERAGE,
  PERF_CATEGORY_HSA,
] as const;

/** Union of all valid performance-category display strings. */
export type PerfCategory = (typeof PERF_CATEGORY_DISPLAY_ORDER)[number];

/** Derive performance page display category from accountType string. */
export function accountTypeToPerformanceCategory(
  accountType: string | null,
): string {
  return (
    (accountType && PERF_CATEGORY_MAP[accountType]) ?? PERF_CATEGORY_DEFAULT
  );
}

/**
 * Performance categories whose accounts are entirely Retirement-parentCategory.
 * Brokerage is excluded because it spans both Retirement and Portfolio goals.
 */
export const FULLY_RETIREMENT_PERF_CATEGORIES = [
  PERF_CATEGORY_DEFAULT,
  PERF_CATEGORY_HSA,
] as const;

/** Parent-category rollup names used in performance data. */
export const PARENT_CATEGORY_ROLLUPS = ["Retirement", "Portfolio"] as const;

/** A rollup row (Retirement, Portfolio): a sum of the account-type categories. */
export function isRollupCategory(category: string): boolean {
  return PARENT_CATEGORY_ROLLUPS.some((r) => r === category);
}

/** A Performance category row holding money no account row of its year counts
 *  (the summary's `uncountedByAccounts`): its badge and what the badge says. */
export const UNCOUNTED_ROW_LABEL = "No accounts";
export const UNCOUNTED_ROW_HELP =
  "No accounts count in this category this year. If an account changed type, set this row to zero.";

/** A save refused for a performance account not among the household's;
 *  `saved` names what isn't saved. */
export function performanceAccountNotFoundRefusal(saved: string): string {
  return `The performance account chosen isn't among the household's accounts, so ${saved} isn't saved. Choose one of the household's accounts.`;
}

/** HelpTip for the cash-basis annotation (gainLoss + employer contributions) on a
 *  discount-kind account such as ESPP, where the employer amount is a discount, not cash. */
export const CASH_BASIS_HELP =
  "vs. cash paid — ESPP shares are purchased at a discount, so this figure measures against what was actually paid rather than full market value.";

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

/** Combine a Gain/Loss figure with the discount-only portion of employer
 *  contributions to get the cash-basis Gain/Loss. */
export function combineCashBasisGainLoss(
  gainLoss: number,
  discountEmployerSum: number,
): number {
  return gainLoss + discountEmployerSum;
}
