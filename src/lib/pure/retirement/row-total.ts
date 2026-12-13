/** What a Projection year's row shows as its balance: the row's tax buckets. */
import { roundToCents } from "@/lib/utils/math";

/** The row's tax buckets summed; a parent-filtered row (filterYearByParentCategory) scopes them
 *  to that view. Not a retirement answer: those read `retirementBalance`. */
export function rowTotal(yearRow: {
  balanceByTaxType: {
    preTax: number;
    taxFree: number;
    hsa: number;
    afterTax: number;
  };
}): number {
  const b = yearRow.balanceByTaxType;
  return roundToCents(b.preTax + b.taxFree + b.hsa + b.afterTax);
}
