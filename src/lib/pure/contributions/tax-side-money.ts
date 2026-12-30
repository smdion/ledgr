/** A card's own (employee) money by tax side: pre-tax, Roth, after-tax and HSA. */
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import { roundToCents } from "@/lib/utils/math";
import type { ViewMode } from "./view-mode";

export type TaxSideMoney = Record<PortfolioTaxType, number>;

export const noTaxSideMoney = (): TaxSideMoney => ({
  preTax: 0,
  taxFree: 0,
  afterTax: 0,
  hsa: 0,
});

const inCents = (m: TaxSideMoney): TaxSideMoney => ({
  preTax: roundToCents(m.preTax),
  taxFree: roundToCents(m.taxFree),
  afterTax: roundToCents(m.afterTax),
  hsa: roundToCents(m.hsa),
});

/** Each view's split, from the rows' own money in it. */
export function taxSidesByView(
  e: TaxSideMoney & { soFarBySide: TaxSideMoney; yearEndBySide: TaxSideMoney },
): Record<ViewMode, TaxSideMoney> {
  return {
    projected: inCents(e),
    blended: inCents(e.yearEndBySide),
    ytd: inCents(e.soFarBySide),
  };
}
