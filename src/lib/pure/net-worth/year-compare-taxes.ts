/** Two years' tax figures side by side: what was typed on Historical, and each year end's
 *  investments by how they are taxed. */
import { isHsaTaxType } from "@/lib/config/account-types";
import {
  taxTypeBalanceLabel,
  YEAR_COMPARE_TAX_ROWS as ROWS,
} from "@/lib/config/display-labels/year-compare-rows";
import { PORTFOLIO_TAX_TYPE_VALUES } from "@/lib/config/enum-values";
import { sumBy } from "@/lib/utils/math";
import { totalsByTaxType } from "./tax-location";
import { compareMoney, compareRate, type CompareRow } from "./year-compare";
import type { TaxLocationBreakdown } from "./year-end-rows";

export type TaxYear = {
  grossIncome: number | null;
  /** 0: not entered. */
  combinedAgi: number | null;
  taxesPaid: number | null;
  effectiveTaxRate: number | null;
  portfolioByTaxLocation: TaxLocationBreakdown | null;
};

const TAX_TYPES: readonly string[] = PORTFOLIO_TAX_TYPE_VALUES;

/** The HSA row, and the row for a stored tax type this version doesn't know, show when either
 *  year has any. In a year with a split, a type it doesn't name is $0. */
export function taxRows({
  earlier,
  later,
}: Record<"earlier" | "later", TaxYear | null>) {
  const both = <T>(of: (year: TaxYear) => T) => ({
    earlier: earlier && of(earlier),
    later: later && of(later),
  });
  const splitRow = <Name extends string>(
    name: Name,
    label: string,
    counts: (taxType: string) => boolean,
  ): CompareRow<Name> =>
    compareMoney(
      name,
      label,
      both((year) => {
        const totals = [...totalsByTaxType(year.portfolioByTaxLocation)];
        if (totals.length === 0) return null;
        return sumBy(
          totals.filter(([taxType]) => counts(taxType)),
          ([, amount]) => amount,
        );
      }),
    );
  const whenAny = <Name extends string>(row: CompareRow<Name>) =>
    row.earlier || row.later ? [row] : [];
  return [
    compareMoney(
      "grossIncome",
      ROWS.grossIncome,
      both((y) => y.grossIncome),
    ),
    compareMoney(
      "agi",
      ROWS.agi,
      both((y) => (y.combinedAgi === 0 ? null : y.combinedAgi)),
    ),
    compareMoney(
      "taxesPaid",
      ROWS.taxesPaid,
      both((y) => y.taxesPaid),
    ),
    compareRate(
      "effectiveRate",
      ROWS.effectiveRate,
      both((y) => y.effectiveTaxRate),
    ),
    ...PORTFOLIO_TAX_TYPE_VALUES.flatMap((taxType) => {
      const row = splitRow(
        taxType,
        taxTypeBalanceLabel(taxType),
        (key) => key === taxType,
      );
      return isHsaTaxType(taxType) ? whenAny(row) : [row];
    }),
    ...whenAny(
      splitRow(
        "otherTaxType",
        ROWS.otherTaxType,
        (key) => !TAX_TYPES.includes(key),
      ),
    ),
  ];
}
