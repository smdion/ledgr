/** What each figure of the Year-over-Year Comparison reading means, in the Expenses page's words. */
import type { Meaning } from "@/server/tools/figures";

const COUNTED =
  "Spending counts as on the Expenses page: purchases less refunds, transfers and income categories left out.";

export const EXPENSES_COMPARISON_MEANINGS = {
  spent: {
    label: "Spent this period",
    means: `Dollars spent in the budget category in the period asked about this year, money out positive. ${COUNTED}`,
    calculation: "HH-29",
  },
  spentBefore: {
    label: "Spent a year before",
    means: `Dollars spent in the budget category in the same months a year before, money out positive. ${COUNTED}`,
    calculation: "HH-29",
  },
  spentMore: {
    label: "Spent more than a year before",
    means:
      "How much more the category spent this period than in the same months a year before; below zero when it spent less.",
    calculation: "HH-29",
  },
  spentMorePercent: {
    label: "Change from a year before",
    means:
      "That change as a share of the year before's spending; absent when the category spent nothing a year before.",
    calculation: "HH-29",
  },
  totalSpent: {
    label: "Total spent this period",
    means: `Every category's spending in the period this year. ${COUNTED}`,
    calculation: "HH-29",
  },
  totalSpentBefore: {
    label: "Total spent a year before",
    means: `Every category's spending in the same months a year before. ${COUNTED}`,
    calculation: "HH-29",
  },
} satisfies Record<string, Meaning>;
