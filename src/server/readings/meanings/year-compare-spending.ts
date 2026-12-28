/** What each figure of the chat's two-year spending comparison means, in Compare Years' words. */
import type { Meaning } from "@/server/tools/figures";

const COUNTED =
  "money out positive. Spending counts as on the Expenses page: purchases less refunds, with categorized transfers counted and income categories left out. The scope names both years and the months counted.";
const ROW = "The row is the budget category; Total is every category.";

export const YEAR_COMPARE_SPENDING_MEANINGS = {
  spentEarlier: {
    label: "Spent in the earlier year",
    means: `Dollars spent in the earlier year, ${COUNTED} ${ROW}`,
    calculation: "HH-29",
  },
  spentLater: {
    label: "Spent in the later year",
    means: `Dollars spent in the later year, ${COUNTED} ${ROW}`,
    calculation: "HH-29",
  },
  spentChange: {
    label: "Change in spending",
    means: `The later year's spending less the earlier year's; below zero when it fell. ${ROW}`,
    calculation: "HH-29",
  },
  spentChangePercent: {
    label: "Change in spending %",
    means: `That change as a fraction of the earlier year's spending; absent when that was zero. ${ROW}`,
    calculation: "HH-29",
  },
  budgeted: {
    label: "Budgeted",
    means:
      "Dollars budgeted in the budget app in that year, for the same months as the spending. A category without this figure has no budget record, which isn't a budget of zero.",
    calculation: "HH-29",
  },
  budgetDifference: {
    label: "Spent less budgeted",
    means:
      "That year's spending less what was budgeted for the same months: above zero is over budget, below zero is under.",
    calculation: "HH-29",
  },
} satisfies Record<string, Meaning>;
