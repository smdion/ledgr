/** What each figure of the chat's budget tool means, in the Budget page's
 *  words. */
import type { Meaning } from "@/server/tools/figures";

export const BUDGET_NOT_SET_UP =
  "Not set up: there is no active Budget profile, so the Budget page shows no budget.";

export const BUDGET_MEANINGS = {
  activeColumn: {
    label: "Budget",
    means:
      "The household's budget: the active column (spending level) of the active Budget profile, as the Budget page shows it.",
    glossary: "Budget",
    calculation: "HH-27",
  },
  annualTotal: {
    label: "Budget for the year",
    means: "The active column's monthly total × 12.",
    calculation: "HH-27",
  },
  annualTotalByMonths: {
    label: "Budget for the year",
    means:
      "Each column's monthly total × the months it covers, summed: this profile spends at different levels through the year.",
    calculation: "HH-27",
  },
  netMonthlyIncome: {
    label: "Monthly take-home for the budget",
    means:
      "Take-home from regular checks only, no bonus, counted as each job's budget checks a month (2 for biweekly, not 26 ÷ 12). 12 × this understates the year's take-home. Null: no one has a paycheck.",
    calculation: "PAY-30",
  },
} satisfies Record<string, Meaning>;

export const COLUMN_LEGEND = {
  active: {
    label: "Active column",
    means:
      "Yes for the household's budget; the other columns are other spending levels on this profile.",
    glossary: "Budget",
  },
  months: {
    label: "Months",
    means:
      "The months of the year this column covers. Null: the profile doesn't weight its columns by months.",
  },
  totalMonthly: {
    label: "Monthly total",
    means: "This column's budget for a month, as entered (today's dollars).",
    calculation: "HH-27",
  },
  essentialTotal: {
    label: "Essential",
    means: "This column's essential items for a month.",
    calculation: "HH-27",
  },
  discretionaryTotal: {
    label: "Discretionary",
    means: "This column's discretionary items for a month.",
    calculation: "HH-27",
  },
  total: {
    label: "Category total",
    means: "This category's budget for a month in this column.",
  },
  amount: {
    label: "Item amount",
    means: "This item's budget for a month in this column.",
  },
  essential: {
    label: "Essential item",
    means: "Yes when the item is marked essential.",
  },
} satisfies Record<string, Meaning>;
