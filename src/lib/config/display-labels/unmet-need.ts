// Unmet-need labels: the part of a year's unmet need Portfolio money could cover, which the
// Retirement table's notes and the year tooltips (Retirement and Brokerage) name.

/** Words after an unmet need's amount or name: "(before tax)" when it is counted before tax. */
export const unmetBasisNote = (basis?: "before_tax" | "after_tax") =>
  basis === "before_tax" ? " (before tax)" : "";

/** The unmet need's one nameable part: its noun and tooltip line. */
export const UNMET_PART_LABEL = { nonRetirement: "Portfolio money" } as const;
export const UNMET_PART_LINE = {
  nonRetirement: `· ${UNMET_PART_LABEL.nonRetirement} could cover`,
} as const;
