import {
  WEALTH_FORMULA_AGE_CUTOFF,
  WEALTH_FORMULA_BASE_DENOMINATOR,
} from "@/lib/constants";

/** Money Guy's expected net worth, an average accumulator's: age × income ÷ (10 + the
 *  years left until 40). Null with no income, or none known: it measures against pay. */
export function expectedNetWorth(
  averageAge: number,
  income: number | null,
): number | null {
  if (income === null || income <= 0 || averageAge <= 0) return null;
  const yearsUntil40 = Math.max(0, WEALTH_FORMULA_AGE_CUTOFF - averageAge);
  return (
    (averageAge * income) / (WEALTH_FORMULA_BASE_DENOMINATOR + yearsUntil40)
  );
}
