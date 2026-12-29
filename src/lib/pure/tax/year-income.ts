/**
 * One year's income, by stream, and its MAGI (`yearMagi`). The caller
 * supplies the taxable share of Social Security; MAGI is a reading of these
 * streams, never a hand sum.
 */
import { roundToCents } from "../../utils/math";

export type YearIncome = {
  /** W-2 wages (box 1), pay less the payroll money income tax skips, less the Traditional IRA
   *  deduction: every MAGI read from here is after it. */
  readonly wages: number;
  readonly traditionalDraws: number;
  readonly rothConversions: number;
  /** Non-qualified Roth earnings: ordinary income. */
  readonly rothTaxableGrowth: number;
  /** The gains portion of brokerage sales. */
  readonly realizedGains: number;
  readonly socialSecurity: { readonly gross: number; readonly taxable: number };
};

/** A year's income beside its wages and conversions: a gap year's draw
 *  and Social Security. */
export type IncomeBesideWages = Omit<YearIncome, "wages" | "rothConversions">;

/** What MAGI reads of a year's income: of Social Security, the taxable share. */
type MagiIncome = Omit<YearIncome, "socialSecurity"> & {
  readonly socialSecurity: Pick<YearIncome["socialSecurity"], "taxable">;
};

/** The year's MAGI, one figure for every rule that reads it: IRMAA (20 CFR
 *  § 418.1010), NIIT (IRC § 1411(d)) and the senior deduction's phase-out
 *  (IRC § 151(d)(5)(C)). They add tax-exempt interest or excluded foreign
 *  income to AGI, and Ledgr models neither. To the cent: the edges it meets
 *  (IRMAA's tiers) are stated in dollars, so a sum's term order can't decide. */
export function yearMagi(income: MagiIncome): number {
  return roundToCents(
    income.wages +
      income.traditionalDraws +
      income.rothTaxableGrowth +
      income.rothConversions +
      income.realizedGains +
      income.socialSecurity.taxable,
  );
}
