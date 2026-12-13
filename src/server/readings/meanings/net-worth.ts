/** What each figure of the chat's net worth tool means, in the Trends and
 *  Historical pages' words. */
import type { Meaning } from "@/server/tools/figures";

const AT_YEAR_END =
  "at the year's end, in that year's dollars; the current year as of its latest snapshot";

/** One legend for every year row of the net worth tool. */
export const YEAR_LEGEND = {
  year: {
    label: "Year",
    means:
      "The calendar year. A past year is as finalized at its end; the current year is as of snapshotDate.",
  },
  isCurrentYear: {
    label: "Current year",
    means: "Yes for this year, which isn't finalized yet.",
  },
  netWorth: {
    label: "Net worth",
    means: `Everything owned less everything owed, ${AT_YEAR_END}. The home counts at its market value.`,
    calculation: "HH-22",
  },
  netWorthChange: {
    label: "Change",
    means:
      "Net worth's change in dollars since the year before it, as the Trends page's Year-over-Year History shows it. Null for the first year.",
    calculation: "HH-21",
  },
  netWorthChangePercent: {
    label: "Change %",
    means:
      "That change as a fraction of the year before's net worth. Null for the first year, or when that net worth was 0.",
    calculation: "HH-21",
  },
  netWorthChangeToLatest: {
    label: "Change to the latest year",
    means:
      "Net worth's change in dollars from this year to the latest year in the table, as the Historical page's Total Growth gives it from the first year. 0 for the latest year.",
    calculation: "HH-21",
  },
  totalAssets: {
    label: "Assets",
    means: `All accounts, cash, the home and other assets, ${AT_YEAR_END}.`,
    calculation: "HH-22",
  },
  totalLiabilities: {
    label: "Liabilities",
    means: `The mortgage and other debts, ${AT_YEAR_END}.`,
    calculation: "HH-22",
  },
  allAccounts: {
    label: "All accounts",
    means: `Every investment account, Retirement and Portfolio alike, ${AT_YEAR_END}. Not Portfolio money alone, and not the Projection's retirement money.`,
    glossary: "Retirement vs Portfolio money",
    calculation: "HH-21",
  },
  cash: { label: "Cash", means: `Cash, ${AT_YEAR_END}.`, calculation: "HH-21" },
  homeValue: {
    label: "Home value",
    means: `The home's estimated value, or its purchase price when no estimate is entered, ${AT_YEAR_END}. 0: no home.`,
    calculation: "HH-23",
  },
  mortgageBalance: {
    label: "Mortgage",
    means: `The mortgage owed, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  otherAssets: {
    label: "Other assets",
    means: `Other assets entered, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  otherLiabilities: {
    label: "Other debts",
    means: `Debts other than the mortgage, ${AT_YEAR_END}.`,
    calculation: "HH-21",
  },
  grossIncome: {
    label: "Gross income",
    means:
      "The year's gross income. A past year: as entered on the Historical page, where 0 can mean none was entered. The current year: the active Salary Profile's expected pay for the year.",
    calculation: "HH-21",
  },
  taxesPaid: {
    label: "Taxes paid",
    means:
      "Taxes paid for the year, as entered on the Historical page. Null: not recorded; the current year never is until it is finalized.",
    calculation: "HH-21",
  },
} satisfies Record<string, Meaning>;
