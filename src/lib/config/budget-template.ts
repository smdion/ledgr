// Default budget template — pre-populates new profiles with standard household categories.
// Categories and subcategories mirror common budgeting frameworks (Dave Ramsey, YNAB).
// All amounts default to 0; users fill in their own numbers after creation.
import type { CountsAs } from "./enum-values";

type BudgetTemplateItem = {
  category: string;
  subcategory: string;
  isEssential: boolean;
  countsAs: CountsAs;
};

/** One category's lines: [name, what it counts as]. */
const lines = (
  category: string,
  isEssential: boolean,
  items: readonly (readonly [subcategory: string, countsAs: CountsAs])[],
): BudgetTemplateItem[] =>
  items.map(([subcategory, countsAs]) => ({
    category,
    subcategory,
    isEssential,
    countsAs,
  }));

export const BUDGET_TEMPLATE: BudgetTemplateItem[] = [
  ...lines("Housing", true, [
    ["Mortgage/Rent", "housing"],
    ["Property Taxes", "housing"],
    ["HOA", "housing"],
  ]),
  ...lines("Utilities", true, [
    ["Electric", "utilities"],
    ["Gas", "utilities"],
    ["Water/Sewer", "utilities"],
    ["Internet", "utilities"],
    ["Cell Phone", "utilities"],
  ]),
  ...lines("Food", true, [
    ["Groceries", "food"],
    ["Restaurants", "food"],
  ]),
  ...lines("Transportation", true, [
    ["Fuel", "transportation"],
    ["Car Maintenance", "transportation"],
  ]),
  ...lines("Insurance", true, [
    ["Car Insurance", "insurance"],
    ["Homeowners Insurance", "insurance"],
    ["Life Insurance", "insurance"],
  ]),
  ...lines("House Upkeep", true, [
    ["General Household", "housing"],
    ["Home Improvement", "housing"],
    ["Lawn/Garden", "housing"],
  ]),
  ...lines("Personal", true, [
    ["Clothing", "clothing"],
    ["Self Care", "personal"],
  ]),
  ...lines("Fun Money", true, [
    ["Subscriptions", "personal"],
    ["Entertainment", "recreation"],
    ["Gifts", "personal"],
  ]),
  // Non-essential (not counted in emergency fund)
  ...lines("Not in Emergency Fund", false, [
    ["Giving", "giving"],
    ["Investments", "saving"],
  ]),
];
