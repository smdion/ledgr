/** A card's own money by tax side in each view. Invented figures only. */
import { describe, expect, it } from "vitest";
import {
  noTaxSideMoney,
  taxSidesByView,
} from "@/lib/pure/contributions/tax-side-money";

describe("taxSidesByView", () => {
  const entry = {
    ...noTaxSideMoney(),
    preTax: 6000,
    taxFree: 4000,
    soFarBySide: { ...noTaxSideMoney(), preTax: 3000.004 },
    yearEndBySide: { ...noTaxSideMoney(), preTax: 5000, taxFree: 3500 },
  };

  it("is each view's own money, in cents", () => {
    expect(taxSidesByView(entry)).toEqual({
      projected: { preTax: 6000, taxFree: 4000, afterTax: 0, hsa: 0 },
      blended: { preTax: 5000, taxFree: 3500, afterTax: 0, hsa: 0 },
      ytd: { preTax: 3000, taxFree: 0, afterTax: 0, hsa: 0 },
    });
  });
});
