import {
  WEALTH_FORMULA_AGE_CUTOFF,
  WEALTH_FORMULA_BASE_DENOMINATOR,
} from "@/lib/constants";

/** Money Guy's expected net worth, an average accumulator's: age × income ÷ (10 + the
 *  years left until 40). */
export function expectedNetWorth(averageAge: number, income: number): number {
  const yearsUntil40 = Math.max(0, WEALTH_FORMULA_AGE_CUTOFF - averageAge);
  return (
    (averageAge * income) / (WEALTH_FORMULA_BASE_DENOMINATOR + yearsUntil40)
  );
}
