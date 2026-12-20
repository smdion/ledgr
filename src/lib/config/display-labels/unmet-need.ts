// Unmet-need labels: the parts a year's unmet need could be covered from, which the
// Retirement table's notes and the year tooltips (Retirement and Brokerage) name.

/** Words after an unmet need's amount or name: "(before tax)" when it is counted before tax. */
export const unmetBasisNote = (basis?: "before_tax" | "after_tax") =>
  basis === "before_tax" ? " (before tax)" : "";

/** Each unmet-need part's noun and tooltip line: they overlap, never added. */
export const UNMET_PART_LABEL = {
  penaltyAvoided: "penalty-locked money",
  nonRetirement: "Portfolio money",
} as const;
export const UNMET_PART_LINE = {
  penaltyAvoided: `· ${UNMET_PART_LABEL.penaltyAvoided} could cover`,
  nonRetirement: `· ${UNMET_PART_LABEL.nonRetirement} could cover`,
} as const;
