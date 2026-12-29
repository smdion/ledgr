/**
 * What a run delivers after tax, in today's dollars: each year's spending, plus the money left
 * as if sold at that year's end. Judges Roth conversion choices and withdrawal strategies
 * (docs/CALCULATIONS.md RET-12, WDR-21).
 */
import type { TaxBuckets } from "@/lib/pure/accounts/account-balances.types";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";
import { RETIREMENT_PAGE_PARENT } from "@/lib/config/retirement-page-view";
import { filterYearByParentCategory } from "./parent-category-filter";

/** Tax on Traditional money left at the end: a flat guess, not the household's own bracket. HSA
 *  money left is untaxed, as its draws after 65 are (docs/CALCULATIONS.md RET-23). */
export const ASSUMED_TERMINAL_RATE = 0.22;

/** Tax on a brokerage's gain left at the end, as if sold (no step-up at death). */
export const ASSUMED_TERMINAL_GAIN_RATE = 0.15;

/** Value gap (today's dollars) below which two runs tie: the solver's rounding moves a run's
 *  value by a few dollars, and a strict comparison would let that noise decide. */
export const VALUE_TIE_TOLERANCE = 50;

/** A year row's facts the value reads; `priceLevel` is 1 in the as-of year. */
type ValuedYear = {
  spending: number;
  /** The IRMAA surcharge paid out of `spending` (inside the budget): a cost, not value. */
  irmaaInSpending: number;
  priceLevel: number;
  balanceByTaxType: TaxBuckets;
};

/** Whether the run pays IRMAA on top of the budget (then `spending` already leaves it out). */
type IrmaaPlacement = { irmaaOnTopOfBudget?: boolean };

/** Every bucket after the terminal tax, in the year's own dollars. */
function afterTaxBalance(buckets: TaxBuckets): number {
  const gain = Math.max(0, buckets.afterTax - buckets.afterTaxBasis);
  return (
    buckets.preTax * (1 - ASSUMED_TERMINAL_RATE) +
    buckets.taxFree +
    buckets.hsa +
    buckets.afterTax -
    gain * ASSUMED_TERMINAL_GAIN_RATE
  );
}

/** Each year's value through it, in today's dollars: the spending so far plus its after-tax balance. */
export function afterTaxValueByYear(years: readonly ValuedYear[]): number[] {
  let spent = 0;
  return years.map((y) => {
    spent += (y.spending - y.irmaaInSpending) / y.priceLevel;
    return spent + afterTaxBalance(y.balanceByTaxType) / y.priceLevel;
  });
}

/** A run's value through each decumulation year, counting retirement money only, as every
 *  retirement answer does (`filterYearByParentCategory`). */
export function retirementValueByYear(
  years: readonly EngineDecumulationYear[],
  input: IrmaaPlacement,
): number[] {
  return afterTaxValueByYear(
    years.map((y) => ({
      spending: y.spending,
      irmaaInSpending: input.irmaaOnTopOfBudget === true ? 0 : y.irmaaCost,
      priceLevel: y.priceLevel,
      balanceByTaxType: filterYearByParentCategory(y, RETIREMENT_PAGE_PARENT)
        .balanceByTaxType,
    })),
  );
}

/** The choice leaving the most after-tax value. One within the tie tolerance of it that
 *  `isCurrent` marks wins instead, since moving gains nothing. */
export function mostValuable<T extends { afterTaxValue: number }>(
  choices: readonly T[],
  isCurrent: (choice: T) => boolean,
): T | undefined {
  const best = choices.reduce<T | undefined>(
    (top, c) => (top && top.afterTaxValue >= c.afterTaxValue ? top : c),
    undefined,
  );
  const current = choices.find(isCurrent);
  return best &&
    current &&
    best.afterTaxValue - current.afterTaxValue <= VALUE_TIE_TOLERANCE
    ? current
    : best;
}

/** A run's value at its last decumulation year. A plan with no retirement year has none to
 *  rank: it is 0 there, so every candidate ties. */
export function retirementValue(
  years: readonly EngineDecumulationYear[],
  input: IrmaaPlacement,
): number {
  const byYear = retirementValueByYear(years, input);
  return byYear.length === 0 ? 0 : byYear[byYear.length - 1]!;
}
