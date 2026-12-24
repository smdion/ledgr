// Wealth progress labels: the wealth score's tiers and milestone statuses.

import { WEALTH_TIER_PAW_MIN, WEALTH_TIER_UAW_MAX } from "@/lib/constants";
import { formatList } from "@/lib/utils/format-list";

// ---------------------------------------------------------------------------
// Wealth score tier labels (shared by MetricsRow + Financial Checkup)
// ---------------------------------------------------------------------------

type WealthTier = "paw" | "aaw" | "uaw";

/** Derive the wealth tier and display label from a wealth-formula score
 *  (net worth ÷ expected net worth). PAW at 2× or more, UAW at ½ or less,
 *  AAW in between — The Millionaire Next Door's bands. */
export function wealthScoreTier(aawScore: number): {
  tier: WealthTier;
  label: string;
  shortLabel: string;
} {
  if (aawScore >= WEALTH_TIER_PAW_MIN) {
    return {
      tier: "paw",
      label: "PAW — Prodigious Accumulator",
      shortLabel: "PAW — Prodigious",
    };
  }
  if (aawScore > WEALTH_TIER_UAW_MAX) {
    return {
      tier: "aaw",
      label: "AAW — Average Accumulator",
      shortLabel: "AAW — Average",
    };
  }
  return {
    tier: "uaw",
    label: "UAW — Under Accumulator",
    shortLabel: "UAW — Under",
  };
}

/** Beside a finalized year's FI target when none was recorded at finalize. */
export const FI_TARGET_NOT_RECORDED_LABEL =
  "Today's target: not recorded at finalize";

/** Under a score's dash: the years whose gross income it needs. */
export const scoreNeedsIncomeNote = (score: string, years: readonly number[]) =>
  `${score} needs gross income for ${formatList(years.map(String))}. An admin can add it on Historical.`;

/** In place of an amount no record gives. */
export const NOT_RECORDED_LABEL = "Not recorded";

/** Net Worth Comparison: where a date's balances beside its investments come
 *  from; null when no year-end is recorded by then. */
export function comparisonBalancesNote(
  source: { from: "today" } | { from: "yearEnd"; year: number } | null,
): string {
  if (source === null) return "Other balances: no year-end recorded by then";
  return source.from === "today"
    ? "Other balances: today"
    : `Other balances: end of ${source.year}`;
}

/** Net Worth Comparison's help text, and the notes under its figures. */
export const COMPARISON_HELP =
  "Compare your net worth between two dates. Investments come from the nearest snapshot. For a past date, every other balance is the last year-end's.";
export const COMPARISON_BASIS_NOTES = [
  "Investments come from the snapshot nearest each date.",
  "For a past date, home value, cash, mortgage, and other assets and liabilities are as of the last year-end on or before it.",
];

// ---------------------------------------------------------------------------
// Milestone statuses (Milestones page)
// ---------------------------------------------------------------------------

export const MILESTONE_STATUS_LABELS: Record<
  "reached" | "onTrack" | "behind" | "unknown" | "covered",
  string
> = {
  reached: "Reached",
  onTrack: "On track",
  behind: "Behind",
  unknown: "Not enough data",
  covered: "Covered by Social Security",
};

/** The Housing and paid-off home milestones' headline when no mortgage is owed. */
export const NO_MORTGAGE_OWED_HEADLINE = {
  paidOff: "Mortgage paid off",
  none: "No mortgage on file",
} as const;

/** Why there is no FI target: Social Security covers the Retirement budget,
 *  or the inputs aren't there. */
export const FI_TARGET_LABELS = {
  covered: "Social Security covers the Retirement budget",
  unknown: "Set a budget to get an FI target",
} as const;

/** Relocation's note when Social Security covers one arm's spending. */
export const RELOCATION_COVERED_ARM = {
  target: "covered by Social Security",
  note: "Social Security covers that Retirement budget, so it counts as $0 in the added nest egg.",
} as const;
