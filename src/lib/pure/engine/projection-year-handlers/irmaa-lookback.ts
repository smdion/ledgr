/** The IRMAA lookback: premium year N reads tax year N−2's MAGI
 *  (42 USC 1395r(i)(4)(B)(i); 20 CFR 418.1135). */
import { yearMagi, type YearIncome } from "@/lib/pure/tax/year-income";

/** One tax year as IRMAA reads it: its MAGI, the Roth conversion in it, and
 *  whether it was worked (it had wages: a retirement year left partway through). */
export type IrmaaTaxYear = {
  year: number;
  magi: number;
  rothConversion: number;
  worked: boolean;
};

/** The projection's recorded tax years so far: each one's whole income, by year. */
export type TaxYears = ReadonlyMap<number, YearIncome>;

/** The tax year premium year `year` reads: year − 2, when that is a retirement
 *  year. Stopping work is a life-changing event (418.1205(d)), for which SSA
 *  reads the retired year's own income, so a year still worked is never read.
 *  `firstRetirementYear` is null while the plan works. */
export function irmaaLookbackYear(
  taxYears: TaxYears,
  year: number,
  firstRetirementYear: number | null,
): IrmaaTaxYear | undefined {
  const read = year - 2;
  if (firstRetirementYear === null || read < firstRetirementYear)
    return undefined;
  const income = taxYears.get(read);
  return income && irmaaTaxYear(read, income);
}

/** A year's income as the tax year IRMAA reads. */
export const irmaaTaxYear = (year: number, income: YearIncome) => ({
  year,
  magi: yearMagi(income),
  rothConversion: income.rothConversions,
  worked: income.wages > 0,
});
