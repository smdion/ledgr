/**
 * What a budget line counts as: the 12 categories of Dave Ramsey's budget forms, each with his
 * range as a share of take-home pay. Sources (CALCULATIONS HH-31):
 * - "Recommended Percentages": https://cdn.ramseysolutions.net/pdf/fpu/fpuonline/recommended_budget_percentages.pdf
 * - "Monthly Cash Flow Plan", what goes in each: https://cdn.ramseysolutions.net/pdf/fpu/fpuonline/monthly_cash_flow_plan.pdf
 */
import type { CountsAs } from "./enum-values";

export type CountsAsRange = {
  low: number;
  high: number;
  /** Money he wants people to reach the range with. The other ranges are limits. */
  isGoal?: true;
};

export const COUNTS_AS_LABELS: Readonly<Record<CountsAs, string>> = {
  housing: "Housing",
  utilities: "Utilities",
  food: "Food",
  transportation: "Transportation",
  clothing: "Clothing",
  medical: "Medical/Health",
  insurance: "Insurance",
  personal: "Personal",
  recreation: "Recreation",
  giving: "Giving",
  saving: "Saving",
  debts: "Debts",
  not_compared: "Not compared",
};

/** His ranges. A line the household keeps out of them has none. */
export const COUNTS_AS_RANGES: Readonly<
  Record<CountsAs, CountsAsRange | null>
> = {
  housing: { low: 0.25, high: 0.35 },
  utilities: { low: 0.05, high: 0.1 },
  food: { low: 0.05, high: 0.15 },
  transportation: { low: 0.1, high: 0.15 },
  clothing: { low: 0.02, high: 0.07 },
  medical: { low: 0.05, high: 0.1 },
  insurance: { low: 0.1, high: 0.25 },
  personal: { low: 0.05, high: 0.1 },
  recreation: { low: 0.05, high: 0.1 },
  giving: { low: 0.1, high: 0.15, isGoal: true },
  saving: { low: 0.1, high: 0.15, isGoal: true },
  debts: { low: 0.05, high: 0.1 },
  not_compared: null,
};

/** The Dashboard's row for lines nobody has sorted. */
export const NOT_SORTED_ROW_LABEL = "Not sorted yet";

/** The Budget page's sorting section. */
export const SORT_LINES_WORDS = {
  title: "What does each line count as?",
  left: (unsorted: number, lines: number) =>
    unsorted === 0
      ? "Every line is sorted"
      : `${unsorted} of ${lines} lines not sorted yet`,
  noSuggestion: "No suggestion",
  acceptAll: (count: number) =>
    `Accept ${count} ${count === 1 ? "suggestion" : "suggestions"}`,
  note: "Suggestions come from the line's name. Nothing is saved until you accept or choose. \"Not compared\" keeps a line on the Dashboard's card without a range.",
} as const;

export const RAMSEY_RANGES_HELP =
  "Ranges are Dave Ramsey's Recommended Percentages, shares of take-home pay. He calls them suggestions: with a higher income, some, like food, will be lower. His newer advice keeps housing at 25% or less. Giving and Saving are goals, met when they reach the range. The rest are met at or under it. His goal for Debts is 0%.";

export const RANGES_NEED_NET =
  "Ramsey's ranges are shares of take-home pay. Choose Net to compare with them.";
