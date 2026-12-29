// Wealth progress labels: the wealth score's tiers and milestone statuses.

import {
  WEALTH_TIER_AVERAGE_MIN,
  WEALTH_TIER_CLOSE_MIN,
  WEALTH_TIER_PAW_MIN,
} from "@/lib/constants";
import { formatList } from "@/lib/utils/format-list";

// ---------------------------------------------------------------------------
// Wealth score tier labels (shared by MetricsRow + Financial Checkup)
// ---------------------------------------------------------------------------

type WealthTier = "paw" | "close" | "aaw" | "below";

/** The band a Wealth Score (net worth ÷ expected net worth) falls in, and its label.
 *  The bands are Money Guy's: 2× Prodigious, 1.5× close to it, 1× Average, and under 1×. */
export function wealthScoreTier(score: number): {
  tier: WealthTier;
  label: string;
  shortLabel: string;
} {
  if (score >= WEALTH_TIER_PAW_MIN) {
    return {
      tier: "paw",
      label: "PAW — Prodigious Accumulator",
      shortLabel: "PAW — Prodigious",
    };
  }
  if (score >= WEALTH_TIER_CLOSE_MIN) {
    return {
      tier: "close",
      label: "Close to Prodigious",
      shortLabel: "Close to Prodigious",
    };
  }
  if (score >= WEALTH_TIER_AVERAGE_MIN) {
    return {
      tier: "aaw",
      label: "AAW — Average Accumulator",
      shortLabel: "AAW — Average",
    };
  }
  return {
    tier: "below",
    label: "Below average",
    shortLabel: "Below average",
  };
}

/** Beside a finalized year's FI target when none was recorded at finalize. */
export const FI_TARGET_NOT_RECORDED_LABEL =
  "Today's target: not recorded at finalize";

/** Net Worth's two scores, as every surface names them. */
export const WEALTH_SCORE_LABEL = "Wealth Score";
export const VS_INCOME_EARNED_LABEL = "Net worth vs. income earned";

/** Under Net worth vs. income earned: how much of a working life the share covers. */
export const incomeOnRecordNote = (years: number) =>
  `Over ${years} ${years === 1 ? "year" : "years"} of income on record`;

/** Under a score's dash: the years whose gross income it needs. */
export const scoreNeedsIncomeNote = (score: string, years: readonly number[]) =>
  `${score} needs gross income for ${formatList(years.map(String))}. An admin can add it on Historical.`;

/** In place of an amount no record gives. */
export const NOT_RECORDED_LABEL = "Not recorded";

/** Net Worth Comparison: where a date's balances beside its investments come
 *  from; null when no year-end is recorded by then. */
export function comparisonBalancesNote(
  source:
    | { from: "today" }
    | { from: "yearEnd"; year: number }
    | {
        from: "budgetApp";
        day: string;
        year: number;
        yearEndParts: (keyof typeof YEAR_END_PART_LABELS)[];
      }
    | null,
  formatDay: (day: string) => string,
): string {
  if (source === null) return "Other balances: no year-end recorded by then";
  if (source.from === "today") return "Other balances: today";
  if (source.from === "yearEnd") return `Other balances: end of ${source.year}`;
  const onDay = `Other balances: ${formatDay(source.day)}`;
  if (source.yearEndParts.length === 0) return onDay;
  const parts = source.yearEndParts.map((part) => YEAR_END_PART_LABELS[part]);
  return `${onDay}. ${parts.join(" and ")}: end of ${source.year}`;
}
const YEAR_END_PART_LABELS = {
  homeValue: "Home value",
  otherAssets: "Other assets",
} as const;

/** Net Worth Comparison's help text, and the notes under its figures. */
export const COMPARISON_HELP =
  "Compare your net worth between two dates. Investments come from the nearest snapshot. The text under each figure says which day its other balances are from.";
export const COMPARISON_BASIS_NOTES = [
  "Investments come from the snapshot nearest each date.",
  "For a past date, balances linked to your budget app are from that snapshot's day. An unlinked home or other asset keeps its last year-end value.",
  "If its history doesn't cover your cash and every debt that day, all balances are the last year-end's.",
];
/** When some of a date's balances are from another day than its snapshot. */
export const COMPARISON_DAYS_DIFFER_NOTE =
  "Investments and other balances are from different days. Money moved between them can count twice, or not at all.";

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
  note: "Social Security covers that Retirement budget, so it counts as $0 in the difference.",
} as const;
