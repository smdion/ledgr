/** A Roth conversion's tax: the year's tax with it less the tax without it (IRC § 408A(d)(3)),
 *  the tax on the gain its own tax sale realizes included. */
import { roundToCents } from "../../utils/math";
import { estimateEffectiveTaxRate } from "./tax-estimation";
import type { RateTableRow } from "@/lib/pure/tax/rate-tables";
import type { ConversionIncome } from "./conversion-income";

/** The year's tables a conversion's tax is priced on. */
interface ConversionTaxTables {
  taxBrackets: RateTableRow[];
  taxMultiplier?: number;
  standardDeduction?: number;
}

/** What a conversion adds to the year past its own ordinary tax, and its tax sale's gain. */
export type ConversionTaxTerms = {
  /** The gains tax and NIIT it adds, unrounded, with the year's `taxableSS` and the sale's gains. */
  gainsTaxAdded: (
    conversion: number,
    taxableSS: number,
    saleGains: number,
  ) => number;
  /** The gain a sale of `sold` realizes. */
  saleGainsOf: (sold: number) => number;
};

/** A conversion → its whole tax and its tax sale's gains. The sale pays the tax on its own gains
 *  too: with T the tax before any sale and r the tax each dollar of a sale of T adds, it sells
 *  T ÷ (1 − r). That is exact while the gains stay in one rate. Where the last of them cross into
 *  another, it is an estimate (CALCULATIONS.md RET-11). It is Infinity when no sale pays it, or
 *  when the tax before any sale is already past `payable`. */
export function conversionTaxOf(
  yearTaxableIncome: number,
  t: ConversionTaxTables & { taxTerms: ConversionTaxTerms },
  income: Pick<ConversionIncome, "ordinary" | "taxableSS">,
): (
  conversion: number,
  payable?: number,
) => { tax: number; saleGains: number } {
  const { gainsTaxAdded, saleGainsOf } = t.taxTerms;
  const taxWith = (conversion: number, saleGains: number) =>
    roundToCents(
      unroundedConversionTax(
        yearTaxableIncome,
        income.ordinary(conversion, saleGains),
        t,
      ) +
        gainsTaxAdded(
          conversion,
          income.taxableSS(conversion + saleGains),
          saleGains,
        ),
    );
  const unpayable = { tax: Infinity, saleGains: Infinity };
  return (conversion, payable = Infinity) => {
    const beforeSale = taxWith(conversion, 0);
    // The sale only adds to it, so there is nothing more to price.
    if (beforeSale > payable) return unpayable;
    const gainsBefore = saleGainsOf(beforeSale);
    if (gainsBefore <= 0) return { tax: beforeSale, saleGains: 0 };
    const addedPerDollarSold =
      (taxWith(conversion, gainsBefore) - beforeSale) / beforeSale;
    // A sold dollar that adds a dollar of tax pays nothing: no brokerage is enough.
    if (addedPerDollarSold >= 1) return unpayable;
    const sold = roundToCents(beforeSale / (1 - addedPerDollarSold));
    const tax = taxWith(conversion, saleGainsOf(sold));
    // The brokerage sells the tax, so the year's gains are that sale's.
    return { tax, saleGains: saleGainsOf(tax) };
  };
}

/** The year's tax on `income` (gross), unrounded: a conversion's tax is a difference of two. */
function yearTax(income: number, t: ConversionTaxTables): number {
  if (income <= 0) return 0;
  return (
    income *
    estimateEffectiveTaxRate(
      income,
      t.taxBrackets,
      t.taxMultiplier,
      t.standardDeduction,
    )
  );
}

/** The incremental tax of a conversion adding `addedIncome` on top of `yearTaxableIncome`:
 *  tax(income + added) − tax(income), not effective_rate × conversion. Unrounded: callers round
 *  the whole tax once. */
function unroundedConversionTax(
  yearTaxableIncome: number,
  addedIncome: number,
  t: ConversionTaxTables,
): number {
  return Math.max(
    0,
    yearTax(yearTaxableIncome + addedIncome, t) - yearTax(yearTaxableIncome, t),
  );
}
