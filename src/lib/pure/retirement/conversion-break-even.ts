/** When a Roth conversion plan pays for itself, against no conversions. */
import { VALUE_TIE_TOLERANCE } from "./after-tax-value";

/** The first year the conversion plan's after-tax value through that year (`afterTaxValueByYear`)
 *  passes the no-conversion run's by more than the tolerance; null when it never does. */
export function firstBreakEvenYear(
  rows: readonly {
    year: number;
    valueWith: number;
    valueWithout: number;
  }[],
): number | null {
  return (
    rows.find((r) => r.valueWith - r.valueWithout > VALUE_TIE_TOLERANCE)
      ?.year ?? null
  );
}
