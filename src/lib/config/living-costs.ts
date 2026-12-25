/** Ledgr's own guideline ranges (of net take-home pay). Ramsey's budget percentages give
 *  housing at most 25% and giving 10%; the housing range here goes past his. */
type RamseyRange = { name: string; low: number; high: number };

export const RAMSEY_RANGES: RamseyRange[] = [
  { name: "Housing", low: 0.25, high: 0.35 },
  { name: "Food", low: 0.1, high: 0.15 },
  { name: "Transportation", low: 0.1, high: 0.15 },
  { name: "Utilities", low: 0.05, high: 0.1 },
  { name: "Insurance", low: 0.1, high: 0.25 },
  { name: "Savings", low: 0.1, high: 0.15 },
  { name: "Personal", low: 0.1, high: 0.15 },
  { name: "Recreation", low: 0.05, high: 0.1 },
  { name: "Giving", low: 0.1, high: 0.15 },
  { name: "House Upkeep", low: 0.05, high: 0.1 },
];

/**
 * Default mapping from Ledgr's guideline range names → budget category names.
 * Stored as { [rangeName]: budgetCategoryName[] } in app_settings['living_cost_mapping'].
 */
export const DEFAULT_LIVING_COST_MAPPING: Record<string, string[]> = {
  Housing: ["Housing", "Water/Sewer"],
  Food: ["Food"],
  Transportation: ["Transportation"],
  Utilities: ["Utilities"],
  Insurance: ["Insurance"],
  Savings: [
    "Savings",
    "Not in Emergency Fund",
    "Retirement",
    "Contributions",
    "Education",
  ],
  Personal: ["Personal", "Personal Care"],
  Recreation: ["Fun Money", "Recreation", "Travel"],
  Giving: ["Giving"],
  "House Upkeep": ["House Upkeep", "Maintenance"],
};
