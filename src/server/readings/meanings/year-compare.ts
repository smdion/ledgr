/** What each figure of the chat's year comparison means, in the Compare Years page's words. */
import type { Meaning } from "@/server/tools/figures";

const CHANGE_ROW = "The row names both years, the earlier one first.";

export const YEAR_COMPARE_MEANINGS = {
  netWorth: {
    label: "Net worth",
    means:
      "Everything owned less everything owed at the year's end, with the home at its estimated value. For the year in progress: accounts as of the latest snapshot, and cash, home and debts as of today. The row is the year.",
    calculation: "HH-22",
  },
  netWorthChange: {
    label: "Net worth change",
    means: `Net worth's change in dollars from the earlier year to the later one. ${CHANGE_ROW}`,
    calculation: "HH-21",
  },
  netWorthChangePercent: {
    label: "Net worth change %",
    means: `That change as a fraction of the size of the earlier year's net worth (its absolute value). Absent when that net worth was zero. ${CHANGE_ROW}`,
    calculation: "HH-21",
  },
} satisfies Record<string, Meaning>;
