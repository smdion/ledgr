// Compare Years' row names and the lines under its tables. The server words them, so the page
// and the chat say the same.
import { notClosedLines } from "@/lib/config/close-year-words";
import { formatList } from "@/lib/utils/format-list";

export const YEAR_COMPARE_ROWS = {
  netWorth: "Net worth",
  yearChange: "Change during the year",
  saved: "Saved into investment accounts",
  gains: "Investment gains",
  debtPaidDown: "Debt paid down",
  homeValueChange: "Home value change",
  everythingElse: "Everything else",
  mortgageBalance: "Mortgage balance",
  mortgageInterest: "Scheduled mortgage interest",
} as const;

/** Where a year's mortgage balance comes from. */
export type MortgageSource = "schedule" | "live" | "stored";
const FROM_SCHEDULE = "calculated from the loan schedule";
const SOURCE_WORDS: Record<MortgageSource, string> = {
  schedule: FROM_SCHEDULE,
  live: "the live balance from your linked account",
  stored: "as recorded on Historical",
};

/** The mortgage balance's row name, when every year read is worked out. */
export const MORTGAGE_FROM_SCHEDULE = `${YEAR_COMPARE_ROWS.mortgageBalance} (${FROM_SCHEDULE})`;

export const mortgageSourceSays = (
  years: readonly number[],
  source: MortgageSource,
) =>
  `The mortgage balance for ${formatList(years.map(String))} is ${SOURCE_WORDS[source]}.`;

export const noFlowsSays = (year: number) =>
  `Historical has no saving or gains total for ${year}, so ${year}'s "${YEAR_COMPARE_ROWS.everythingElse}" includes them.`;

/** What a year that is over but not closed is made of. */
export const notClosedSays = (year: number) => notClosedLines(year)[0]!;
