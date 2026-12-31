/** The annual withholding a Pub 15-T table gives, for check-withholding.ts. The year's income tax
 *  reads the rate table instead (rate-tables.ts). */

interface TaxBracket {
  min: number;
  max: number | null;
  rate: number;
}

/**
 * Walks brackets bottom-to-top, summing tax on each slice of `income` that
 * falls within each bracket's [min, max) range. Unrounded.
 */
export function sumBracketTax(income: number, brackets: TaxBracket[]): number {
  let total = 0;
  for (const bracket of brackets) {
    if (income < bracket.min) break;
    const upper = bracket.max !== null ? Math.min(income, bracket.max) : income;
    total += (upper - bracket.min) * bracket.rate;
  }
  return total;
}
