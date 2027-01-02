// Historical labels: the year table's column groups and the page's tips.
import { formatDate } from "@/lib/utils/format";

/** The year table's column groups, each shown or hidden as a whole. */
export const HISTORICAL_COLUMN_GROUPS = {
  netWorth: "Net Worth",
  performance: "Performance",
  portfolio: "Investment Breakdown",
  assets: "Assets",
  liabilities: "Liabilities",
  incomeTax: "Income & Tax",
  salary: "Salary",
} as const;

/** This year's End Bal when a snapshot came after the last Performance update: the accounts'
 *  records take a snapshot's balances, not its gain. */
export const endBalanceNewerSays = (snapshotDate: string, updated: string) =>
  `This balance is from the ${formatDate(snapshotDate, "medium")} snapshot. Money in and gain were last updated ${formatDate(updated, "medium")}, so the row may not add up until you update Performance.`;

/** The Historical page's summary tips. */
export const HISTORICAL_TIPS = {
  currentNetWorth: "Your most recent year-end or year-to-date net worth figure",
  totalGrowth:
    "The dollar change in net worth from the earliest year tracked to now",
  yearsTracked:
    "Number of years in the table below, including the current year and a year not closed yet",
};
