/** Which payroll money reduces federal taxable wages, and which FICA wages. */
import type { PaycheckInput } from "./paycheck.types";
import { moneyCarryingChecks } from "./job-last-check";

/** A check's payroll money that isn't FICA wages: up to the FICA-exempt cap over the checks that
 *  carry it; 0 when it is FICA wages (cap null) or not payroll-deducted. */
export function regularFicaExemptPerPeriod(
  ca: PaycheckInput["contributionAccounts"][number],
  input: PaycheckInput,
): number {
  const cap = ca.ficaExemptAnnualCap;
  if (!ca.isPayrollDeducted || cap === null) return 0;
  // Only pre-tax money skips FICA: an after-tax row is FICA wages, as for deductions.
  if (!isPreTax(ca.taxTreatment)) return 0;
  // No cap to spread, so no checks to count: counting walks the year's paydays, and a
  // Simulation asks this in every working year of every trial.
  if (cap === Infinity) return ca.perPeriodContribution;
  const checks = moneyCarryingChecks(ca, input);
  return Math.min(ca.perPeriodContribution, cap / checks);
}

/** Pre-tax treatments: traditional 401k ('pre_tax') and HSA ('hsa') both reduce taxable income. */
export function isPreTax(treatment: string): boolean {
  // lint-violation-ok: "hsa" here is the tax-treatment value (TaxTreatment enum), not an account category
  return treatment === "pre_tax" || treatment === "hsa";
}
