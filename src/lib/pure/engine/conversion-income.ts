/** A Roth conversion's income: the conversion and the Social Security it makes taxable. A
 *  conversion is gross income (IRC § 408A(d)(3)), so it enters provisional income (Pub 915). */
import { roundToCents } from "../../utils/math";
import { taxableSSFor, type ComputeTaxFromSlotsResult } from "./tax-estimation";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";

/** What a conversion adds to the year's ordinary income, and the year's benefits with it. `beside`
 *  is the income added beside the year's: a conversion, and its tax sale's gains (Pub 915 line 3
 *  sums them into provisional income). */
export interface ConversionIncome {
  /** The year's taxable benefits with `beside` added. */
  taxableSS: (beside: number) => number;
  /** `beside` plus the benefits it makes taxable. */
  added: (beside: number) => number;
  /** The ordinary income a conversion adds with its tax sale's `gains` beside it: itself and the
   *  benefits both make taxable (the gains are taxed as gains, above the bands). */
  ordinary: (conversion: number, gains: number) => number;
  /** The largest conversion, at most `upTo`, whose added income is at most `income`
   *  (`largestConversion`). */
  within: (income: number, upTo: number) => number;
}

/** The year's income before the conversion, as it was priced. */
export type ConversionYear = Pick<
  ComputeTaxFromSlotsResult,
  "totalTraditionalWithdrawal" | "rothTaxableGrowth" | "brokerageGainsPortion"
> & {
  /** The year's gross benefits, and their taxable share as priced before the conversion. */
  socialSecurity: { gross: number; taxable: number };
  wages: number;
  filingStatus?: ReturnFilingStatus | null;
};

/** The year's conversion income, from the income it was priced on. */
export function conversionIncome(year: ConversionYear): ConversionIncome {
  const { gross, taxable } = year.socialSecurity;
  const { filingStatus } = year;
  // No benefits, or no filing status to tax them by: the priced share stands.
  if (!filingStatus || gross <= 0) {
    return {
      taxableSS: () => taxable,
      added: (beside) => beside,
      ordinary: (conversion) => conversion,
      within: (income, upTo) => largestConversion(upTo, (c) => c <= income),
    };
  }
  // Every share, the one before the conversion included, is read from the one rule.
  const shareAt = (beside: number) =>
    taxableSSFor(gross, year.wages, year, filingStatus, beside);
  const before = shareAt(0);
  const added = (beside: number) =>
    roundToCents(beside + shareAt(beside) - before);
  return {
    taxableSS: shareAt,
    added,
    ordinary: (conversion, gains) =>
      roundToCents(added(conversion + gains) - gains),
    within: (income, upTo) =>
      largestConversion(upTo, (c) => added(c) <= income),
  };
}

/** The largest conversion that `fits`: all of `upTo`, else the most whole dollars under it (0 when
 *  none). Every limit on a conversion is held here: its bracket, the next IRMAA cliff, the cash for
 *  its tax. `fits` holds for every amount below one it holds for: income and tax only rise with it.
 *  Each pass halves the whole dollars left to try, so there are 53 at most, whatever `upTo` is. */
export function largestConversion(
  upTo: number,
  fits: (conversion: number) => boolean,
): number {
  if (upTo <= 0) return 0;
  if (fits(upTo)) return upTo;
  let fitting = 0;
  let over = Math.min(Math.ceil(upTo), Number.MAX_SAFE_INTEGER);
  while (over - fitting > 1) {
    const middle = Math.floor((fitting + over) / 2);
    if (fits(middle)) fitting = middle;
    else over = middle;
  }
  return fitting;
}
