/** What each figure of the chat's budget reading means, in the Budget page's words. */
import type { Meaning } from "@/server/tools/figures";

export const BUDGET_NOT_SET_UP =
  "Not set up: there is no active Budget profile, so the Budget page shows no budget.";

export const BUDGET_MEANINGS = {
  activeMonthlyTotal: {
    label: "Budget for a month",
    means:
      "The household's budget: the active column (spending level) of the active Budget profile, as the Budget page shows it, a month, as entered (today's dollars). The row names the column.",
    glossary: "Budget",
    calculation: "HH-27",
  },
  otherMonthlyTotal: {
    label: "Other column, a month",
    means:
      "Another column (spending level) of the active Budget profile. Unless the profile weights its columns by months, the household doesn't budget at it. The row names the column.",
    glossary: "Budget",
    calculation: "HH-27",
  },
  columnMonths: {
    label: "Months of the year",
    means:
      "The months of the year this column covers. Only a profile that weights its columns by months has it. The row names the column.",
    calculation: "HH-27",
  },
  essentialTotal: {
    label: "Essential",
    means:
      "The active column's essential items for a month. The row names the column.",
    calculation: "HH-27",
  },
  discretionaryTotal: {
    label: "Discretionary",
    means:
      "The active column's discretionary items for a month. The row names the column.",
    calculation: "HH-27",
  },
  categoryTotal: {
    label: "Category total",
    means:
      "A category's budget for a month in the active column. The row names the category.",
    calculation: "HH-27",
  },
  itemAmount: {
    label: "Item amount",
    means:
      "A budget item's amount for a month in the active column, not essential. The row names the category and the item.",
    calculation: "HH-27",
  },
  essentialItemAmount: {
    label: "Essential item amount",
    means:
      "A budget item marked essential, its amount for a month in the active column. The row names the category and the item.",
    calculation: "HH-27",
  },
  annualTotal: {
    label: "Budget for the year",
    means:
      "The active column's monthly total times twelve. The row names the Budget profile.",
    calculation: "HH-27",
  },
  annualTotalByMonths: {
    label: "Budget for the year",
    means:
      "Each column's monthly total × the months it covers, summed: this profile spends at different levels through the year. The row names the Budget profile.",
    calculation: "HH-27",
  },
  netMonthlyIncome: {
    label: "Monthly take-home for the budget",
    means:
      "Take-home from regular checks only, no bonus, counted as each job's budget checks a month (for a biweekly job the budget's setting, such as two, not a year's checks over twelve months). With a bonus or extra checks, twelve times this understates the year's take-home.",
    calculation: "PAY-30",
  },
} satisfies Record<string, Meaning>;
