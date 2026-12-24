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
  const planned = { preTax: 6000, taxFree: 4000, afterTax: 0, hsa: 0 };

  it("is each view's own money, in cents", () => {
    const ytd = { contributions: 3000, employerMatch: 0 };
    expect(taxSidesByView({ ...entry, ytd })).toEqual({
      projected: planned,
      blended: { preTax: 5000, taxFree: 3500, afterTax: 0, hsa: 0 },
      ytd: { preTax: 3000, taxFree: 0, afterTax: 0, hsa: 0 },
    });
  });

  it("is the planned year in every view with no figures so far", () => {
    expect(taxSidesByView({ ...entry, ytd: null })).toEqual({
      projected: planned,
      blended: planned,
      ytd: planned,
    });
  });
});
