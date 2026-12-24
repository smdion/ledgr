// Tax treatment labels: an account's tax buckets (Traditional, Roth, HSA,
// after-tax), full, short and as column descriptions, and the brokerage gains rate's words.

export const TAX_TREATMENT_LABELS: Record<string, string> = {
  pre_tax: "Traditional",
  tax_free: "Roth",
  after_tax: "After-tax",
  hsa: "HSA",
};

/** The same four treatments by their camel-case key (balances, charts). */
export const TAX_TYPE_LABELS: Record<string, string> = {
  preTax: "Traditional",
  taxFree: "Roth",
  hsa: "HSA",
  afterTax: "After-tax",
};

/** Display label for tax treatment (e.g. `taxFree` → `Tax-Free`) */
export function taxTypeLabel(taxType: string): string {
  return TAX_TYPE_LABELS[taxType] ?? taxType;
}

/** Tooltip descriptions for tax bucket columns in the contribution engine table. */
export const TAX_BUCKET_DESCRIPTIONS: Record<string, string> = {
  preTax:
    "Traditional (pre-tax) contributions + employer match. Taxed on withdrawal.",
  taxFree: "Roth (tax-free) contributions. Tax-free on withdrawal.",
  hsa: "HSA contributions. Triple tax-advantaged.",
  afterTax: "After-tax brokerage contributions. Capital gains tax on growth.",
};

/** Short tax treatment labels for compact display (contribution profiles, badges). */
const TAX_TREATMENT_SHORT_LABELS: Record<string, string> = {
  pre_tax: "Trad",
  tax_free: "Roth",
  after_tax: "After-tax",
  hsa: "HSA",
  // Engine-internal keys (used in projection overrides taxTypeCaps)
  traditional: "Trad",
  roth: "Roth",
};

/** Get short label for a tax treatment value. */
export function taxTreatmentToShortLabel(taxTreatment: string): string {
  return TAX_TREATMENT_SHORT_LABELS[taxTreatment] ?? taxTreatment;
}

/** The brokerage gains rate in Taxes in Retirement. The projection always has a filing status
 *  (`retirementFilingStatus`), so every retirement year taxes gains by bracket. */
export const BROKERAGE_GAINS_RATE_LABEL = "Varies with income";
export const BROKERAGE_GAINS_RATE_TIP =
  "In retirement years, gains are taxed by bracket, on top of that year's other income.";

/** A saved Roth basis figure's name in the note below, by its field. */
export const BASIS_FIELD_TEXT = {
  contributionBasis: "contribution basis",
  conversionBasis: "conversion basis",
} as const;

/** The note for saved Roth basis figures below zero (each one "contribution
 *  basis -$500.00"), which count as $0. */
export function basisBelowZeroNote(figures: string[]): string {
  const [verb, counts] =
    figures.length > 1 ? ["are", "they count"] : ["is", "it counts"];
  return `Saved ${figures.join(" and ")} ${verb} below zero, so ${counts} as $0 and the projection marks this basis estimated. Enter the real figure and save.`;
}
