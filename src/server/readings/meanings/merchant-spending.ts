/** What each figure of the merchant spending reading means, in the Expenses page's words. */
import type { Meaning } from "@/server/tools/figures";

export const MERCHANT_MEANINGS = {
  year: {
    label: "Year",
    means: "The calendar year.",
    calculation: "HH-29",
  },
  spent: {
    label: "Spent at the merchant",
    means:
      "Dollars spent at the merchant that year as the budget app recorded them, in that year's own dollars: purchases less refunds, so money out is positive. Spending counts as on the Expenses page: transfers and income categories are left out.",
    calculation: "HH-29",
  },
  count: {
    label: "Transactions at the merchant",
    means:
      "How many of the budget app's transactions at the merchant counted as spending that year, refunds included.",
    calculation: "HH-29",
  },
} satisfies Record<string, Meaning>;
