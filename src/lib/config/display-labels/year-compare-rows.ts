// Compare Years' row names and the lines under its tables. The server words them, so the page
// and the chat say the same.
import { notClosedLines } from "@/lib/config/close-year-words";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import { formatDate } from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";
import { performanceCategoryLabel, UNCOUNTED_ROW_HELP } from "./performance";
import { RETURN_CAPITAL_NOTES } from "./performance-tips";
import { taxTypeLabel } from "./tax-treatments";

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

export const YEAR_COMPARE_INVESTMENT_ROWS = {
  start: "Start of year",
  moneyIn: "Money in",
  growth: "Growth",
  takenOut: "Money taken out",
  moved: "Moved between accounts",
  accountFees: "Account fees",
  end: "End of year",
  yearReturn: "Return",
} as const;

export const taxTypeBalanceLabel = (taxType: PortfolioTaxType) =>
  `${taxTypeLabel(taxType)} balance`;

/** The Taxes card's other rows. */
export const YEAR_COMPARE_TAX_ROWS = {
  grossIncome: "Gross income",
  agi: "AGI",
  taxesPaid: "Taxes paid",
  effectiveRate: "Effective tax rate",
  otherTaxType: "Balance of an unknown tax type",
} as const;

/** A year that isn't closed has no typed gross income. */
export const incomeEstimateSays = (year: number) =>
  `Gross income for ${year} is Ledgr's estimate for the whole year. Closing the year records it.`;

export const SAVINGS_RATE_ROW = "Savings rate";

/** What the savings rate divides, and why a year in progress can read high. */
export const savingsRateSays = (yearSoFar: number | undefined) => [
  "Savings rate is the money put into investment accounts, the employer's included, divided by gross pay. Net Worth calls it Investment Contribution Rate.",
  ...(yearSoFar === undefined
    ? []
    : [
        `${yearSoFar} so far counts what Performance records and the contributions planned since, and is divided by the pay so far. Money put in from outside pay can make it read high.`,
      ]),
  "The Contributions page works out its savings rate from the accounts' settings, so it can differ.",
];

export const NO_INVESTMENT_YEARS =
  "Performance has no records for these two years.";

/** Beside a year whose category row no account counts (`flagUncountedRows`). */
export const uncountedSays = (year: number, category: string) =>
  `${year}, ${performanceCategoryLabel(category)}: ${UNCOUNTED_ROW_HELP}`;

export const returnSays = (
  year: number,
  of: string,
  state: keyof typeof RETURN_CAPITAL_NOTES,
) => `${of}, ${year}: ${RETURN_CAPITAL_NOTES[state]}`;

/** Net Worth's saving and gains are Historical's, and here they are Performance's. */
export const flowsDifferSays = (year: number) =>
  `Net Worth's saving and gains for ${year} are Historical's, which don't count every Performance row. So they differ from the figures here.`;

/** Net Worth reads the latest snapshot, and Performance its last update. */
export const snapshotDiffersSays = (
  year: number,
  snapshotDate: string,
  updated: string | null,
) =>
  `Net Worth counts ${year}'s accounts at the ${formatDate(snapshotDate, "medium")} snapshot. The figures here are as of the last Performance update${updated ? `, ${formatDate(updated, "medium")}` : ""}.`;
