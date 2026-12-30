/** The income each tax bracket ends at, for the Bracket Ceiling's entries. */
import {
  incomeCapForMarginalRate,
  taxTableYears,
  yearTaxRates,
} from "../engine";
import type { DecumulationDefaults } from "../engine/types";

/** `year` is the tax tables' own year. `income` is the ordinary income, before the standard
 *  deduction, where the bracket at `rate` ends; the open top bracket has none. */
export type BracketIncomeTops = {
  year: number;
  tops: { rate: number; income: number }[];
};

/** The plan's tables for `year`, on its filing status: the income the engine fills each bracket to
 *  (`incomeCapForMarginalRate`). Null when the plan has no dated brackets. */
export function bracketIncomeTops(
  taxRates: DecumulationDefaults["distributionTaxRates"],
  year: number,
): BracketIncomeTops | null {
  const own = yearTaxRates(taxRates, year);
  const { taxBrackets, standardDeduction } = own;
  const tableYear = taxTableYears(own).brackets;
  if (!taxBrackets || tableYear === undefined) return null;
  const tops = taxBrackets
    .filter((b) => b.rate > 0)
    .map(({ rate }) => ({
      rate,
      income: incomeCapForMarginalRate(rate, taxBrackets, standardDeduction),
    }))
    .filter((top) => Number.isFinite(top.income));
  return { year: tableYear, tops };
}
