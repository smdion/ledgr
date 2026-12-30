/** What each figure of the chat's net worth reading means, in the Trends and Historical
 *  pages' words. */
import type { Meaning } from "@/server/tools/figures";

const AT_YEAR_END =
  "at the year's end; the current year: accounts as of the latest snapshot, cash, home and debts as of today";
const OF_ROW = "The row is the year.";

export const NET_WORTH_MEANINGS = {
  year: {
    label: "Year",
    means:
      "The year a row is for, as the Year column of the Trends page's Year-over-Year History writes it. The row's other figures are at that year's end.",
    calculation: "HH-21",
  },
  netWorth: {
    label: "Net worth",
    means: `Everything owned less everything owed, ${AT_YEAR_END}. The home counts at its estimated value, or its purchase price when no estimate is entered: net worth at market, not at cost basis. ${OF_ROW}`,
    calculation: "HH-22",
  },
  change: {
    label: "Change",
    means: `Net worth's change in dollars since the year before it, as the Trends page's Year-over-Year History shows it. Absent for the first year. ${OF_ROW}`,
    calculation: "HH-21",
  },
  changePercent: {
    label: "Change %",
    means: `That change as a fraction of the size of the year before's net worth (its absolute value). Absent for the first year, or when that net worth was zero. ${OF_ROW}`,
    calculation: "HH-21",
  },
  changeToLatest: {
    label: "Change to the latest year",
    means: `Net worth's change in dollars from this year to the latest year, as the Historical page's Total Growth gives it from the first year. ${OF_ROW}`,
    calculation: "HH-21",
  },
  snapshotDate: {
    label: "Current year as of",
    means:
      "The day of the latest snapshot the current year's account balances come from. The current year isn't finalized yet.",
    calculation: "HH-21",
  },
  totalAssets: {
    label: "Assets",
    means: `All accounts, cash, the home and other assets, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-22",
  },
  totalLiabilities: {
    label: "Liabilities",
    means: `The mortgage and other debts, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-22",
  },
  allAccounts: {
    label: "All accounts",
    means: `Every investment account, Retirement and Portfolio alike, ${AT_YEAR_END}. The Year-over-Year History's Investments column. Not Portfolio money alone, and not the Projection's retirement money. ${OF_ROW}`,
    glossary: "Retirement vs Portfolio money",
    calculation: "HH-21",
  },
  cash: {
    label: "Cash",
    means: `Cash, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-21",
  },
  homeValue: {
    label: "Home value",
    means: `The home's estimated value, or its purchase price when no estimate is entered, ${AT_YEAR_END}. Zero: no home (a home counts only with a mortgage entered). ${OF_ROW}`,
    calculation: "HH-23",
  },
  mortgageBalance: {
    label: "Mortgage",
    means: `The mortgage owed, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-21",
  },
  otherAssets: {
    label: "Other assets",
    means: `Other assets entered, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-21",
  },
  otherLiabilities: {
    label: "Other debts",
    means: `Debts other than the mortgage, ${AT_YEAR_END}. ${OF_ROW}`,
    calculation: "HH-21",
  },
  grossIncome: {
    label: "Gross income",
    means: `The year's gross income. A past year: as entered on the Historical page, where zero can mean none was entered. Absent: not recorded. The current year: the pay entered on Historical, or else each job's expected pay between its first and last day, on the active Salary Profile. ${OF_ROW}`,
    calculation: "HH-21",
  },
  taxesPaid: {
    label: "Taxes paid",
    means: `Taxes paid for the year, as entered on the Historical page. Absent: not recorded; the current year never is until it is finalized. ${OF_ROW}`,
    calculation: "HH-21",
  },
} satisfies Record<string, Meaning>;

/** The year asked for has no row in the history. */
export const NO_SUCH_YEAR =
  "There is no year-end history for that year; the history lists the years it has.";
