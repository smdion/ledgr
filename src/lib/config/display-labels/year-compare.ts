// The Compare Years page's words, which the chat's reading of it shares.

/** Where a year stands (closed, over but not closed, in progress, no record), and the words that
 *  follow the year for it. */
const STATE_WORDS = {
  closed: "",
  notClosed: " (not closed yet)",
  soFar: " so far",
  noRecord: " (no record)",
} as const;
export type CompareYearState = keyof typeof STATE_WORDS;
type Year = { year: number; state: CompareYearState };

/** A year with its state: "2025", "2026 so far". */
export const compareYearLabel = ({ year, state }: Year) =>
  `${year}${STATE_WORDS[state]}`;

/** Both years: "2024 and 2025". */
export const comparePairLabel = (pair: { earlier: Year; later: Year }) =>
  `${compareYearLabel(pair.earlier)} and ${compareYearLabel(pair.later)}`;

export const YEAR_COMPARE_WORDS = {
  noYears: "No year is recorded yet.",
  noYearsHint:
    "Add a portfolio snapshot on the Portfolio page. The year in progress then shows here.",
  oneYear:
    "Only one year is recorded, so there is nothing to compare it with yet.",
  notRecorded: "Not recorded",
} as const;
