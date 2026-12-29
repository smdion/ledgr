/**
 * Per-period net pay: gross (salary ÷ its divisor) → pre-tax deductions → federal withholding (IRS annualized
 * method) → FICA → post-tax deductions. Only payroll-deducted contribution accounts are deductions;
 * Section 125 and payroll-FICA-exempt money (HSA) leave the FICA base, 401k deferrals don't.
 */
import type {
  PaycheckInput,
  PaycheckResult,
  DeductionLine,
} from "./paycheck.types";
import { formatUsd } from "../../utils/currency";
import { inputWarnings } from "./input-warnings";
import { roundToCents, safeDivide, sumBy } from "../../utils/math";
import { getPeriodsPerYear } from "../../config/pay-periods";
import { checkWithholding } from "./check-withholding";
import { isPreTax, regularFicaExemptPerPeriod } from "./taxable-wages";
import { calculateBonus } from "./bonus";
import { additionalMedicareWithheld } from "./additional-medicare";
import { bonusOnSchedule } from "./bonus-check";
import { findExtraPaycheckMonths } from "./extra-paycheck-months";
import { buildYearSchedule } from "./year-schedule";
import { checkNet } from "./year-totals";
import { jobChecksThisYear } from "./job-last-check";
import { salaryDivisor, yearPaydays } from "./year-paydays";
import {
  buildPayFrequencyLabel,
  countPeriodsElapsed,
  findNextPayDate,
} from "./pay-periods-in-year";

/** One check's money and the bonus check's: what a year's take-home needs, without the year's
 *  schedule or dates (`calculatePaycheck` adds them). */
export function checkAmounts(input: PaycheckInput) {
  // Periods annualize withholding (Pub 15-T); the divisor sizes each check.
  const periodsPerYear = getPeriodsPerYear(input.payPeriod);
  const divisor = salaryDivisor(input);
  // Other pay on each check: cash lines are paid (gross, net); non-cash
  // lines (imputed income) are only taxed. Each line says which taxes
  // apply, so a cash line exempt from a tax comes back out of that base.
  const earnings = input.earnings;
  const cashEarnings = sumBy(
    earnings.filter((e) => e.isCash),
    (e) => e.amount,
  );
  const sumTaxable = (tax: "federalTaxable" | "ficaTaxable") =>
    sumBy(
      earnings.filter((e) => !e.isCash && e[tax]),
      (e) => e.amount,
    ) -
    sumBy(
      earnings.filter((e) => e.isCash && !e[tax]),
      (e) => e.amount,
    );
  const federalEarningsAdjustment = sumTaxable("federalTaxable");
  const ficaEarningsAdjustment = sumTaxable("ficaTaxable");
  const gross = roundToCents(
    safeDivide(input.annualSalary, divisor, 0)! + cashEarnings,
  );

  // ── Step 1: Classify deductions ──
  // Pre-tax and post-tax lines: input.deductions and payroll-deducted contribution accounts.
  const preTaxDeductions: DeductionLine[] = [];
  const postTaxDeductions: DeductionLine[] = [];

  // Source 1: Paycheck deductions (health insurance, disability, etc.)
  for (const d of input.deductions) {
    if (isPreTax(d.taxTreatment)) {
      preTaxDeductions.push(d);
    } else {
      postTaxDeductions.push(d);
    }
  }

  // Source 2: payroll-deducted contribution accounts (IRA, brokerage are outside the paycheck).
  // FICA-exempt only for a payrollFicaExempt account type (§125, HSA), up to ficaExemptAnnualCap
  // (IRS limit less employer money); 401(k)/403(b) deferrals are always FICA wages.
  for (const ca of input.contributionAccounts) {
    if (!ca.isPayrollDeducted) continue;
    const line: DeductionLine = {
      name: ca.name,
      amount: roundToCents(ca.perPeriodContribution),
      taxTreatment: ca.taxTreatment,
      ficaExempt: false,
    };
    if (isPreTax(ca.taxTreatment)) {
      preTaxDeductions.push(line);
    } else {
      postTaxDeductions.push(line);
    }
  }

  const totalPreTax = sumBy(preTaxDeductions, (d) => d.amount);
  const totalPostTax = sumBy(postTaxDeductions, (d) => d.amount);

  // ── Step 2: Compute FICA base ──
  // Gross minus Section 125 deductions (FICA-exempt, always pre-tax) and payroll-FICA-exempt
  // contributions (HSA, within its cap). 401(k) deferrals stay FICA wages.
  const ficaExemptFromDeductions = sumBy(
    input.deductions.filter((d) => d.ficaExempt),
    (d) => d.amount,
  );
  const ficaExemptFromContributions = sumBy(input.contributionAccounts, (ca) =>
    regularFicaExemptPerPeriod(ca, input),
  );
  const ficaBase =
    gross -
    ficaExemptFromDeductions -
    ficaExemptFromContributions +
    ficaEarningsAdjustment;

  // ── Step 3: Federal withholding (IRS annualized method) ──
  // Federal taxable gross = gross minus ALL pre-tax deductions (401k, HSA, health insurance, etc.)
  // plus taxable benefits not paid in cash (imputed income).
  const federalTaxableGross = gross - totalPreTax + federalEarningsAdjustment;

  const { marginalRate, federalWithholding } = checkWithholding(
    input,
    federalTaxableGross,
    periodsPerYear,
  );

  // ── Step 4: FICA taxes ──
  // On this employer's FICA wages this year: the job's own checks (one W-2 employer is modeled).
  const checks = jobChecksThisYear(input);
  const ssWageBase = input.taxBrackets.socialSecurityWageBase;
  const ssRate = input.taxBrackets.socialSecurityRate;
  const jobFicaWages = ficaBase * checks.total;
  // Wage base reached during the year: per-check SS is the year's SS spread over the job's
  // checks, so per-check net × those checks is true take-home (the year schedule shows timing).
  const passesWageBase = jobFicaWages > ssWageBase;
  const ficaSS = passesWageBase
    ? safeDivide(ssWageBase * ssRate, checks.total, 0)!
    : ficaBase * ssRate;

  // Medicare on the FICA base, no cap. Additional Medicare past the threshold is averaged
  // over the job's checks, like Social Security; the year schedule shows the real checks.
  const additionalMedicarePerCheck = safeDivide(
    additionalMedicareWithheld(input.taxBrackets, jobFicaWages, jobFicaWages),
    checks.total,
    0,
  )!;
  const ficaMedicare =
    ficaBase * input.taxBrackets.medicareRate + additionalMedicarePerCheck;

  // ── Step 5: Bonus estimate ──
  // Uses the IRS supplemental flat rate (e.g. 22%) instead of marginal bracket rate.
  const bonusEstimate = calculateBonus(input, marginalRate, jobFicaWages);

  return {
    gross,
    preTaxDeductions,
    postTaxDeductions,
    totalPreTax,
    totalPostTax,
    ficaBase,
    federalTaxableGross,
    federalWithholding,
    ficaSS,
    ficaMedicare,
    checks,
    passesWageBase,
    // Take-home from the lines shown, each to the cent.
    netPay: checkNet({
      gross,
      preTax: totalPreTax,
      federal: federalWithholding,
      ficaSS,
      ficaMedicare,
      postTax: totalPostTax,
    }),
    bonusEstimate,
  };
}

export function calculatePaycheck(input: PaycheckInput): PaycheckResult {
  const { warnings } = inputWarnings(input);
  const amounts = checkAmounts(input);
  const { gross, totalPreTax, totalPostTax, ficaBase, checks } = amounts;
  const { federalTaxableGross, federalWithholding, bonusEstimate } = amounts;
  if (amounts.passesWageBase)
    warnings.push(
      `Social Security stops once your pay for the year passes ${formatUsd(input.taxBrackets.socialSecurityWageBase)}; per-check figures average it over this job's checks this year.`,
    );

  // ── Step 6: Extra paycheck months (biweekly, 3 paydays; walked from the anchor payday) ──
  const extraPaycheckMonths = findExtraPaycheckMonths(input);

  // ── Step 7: Year schedule ──
  // Every payday, the bonus in its month, SS stopping at the wage base; paydays outside the job pay 0.
  const yearSchedule = buildYearSchedule(
    input,
    gross,
    {
      preTax: totalPreTax,
      postTax: totalPostTax,
      ficaBase,
      federalTaxableGross,
      federalWithholding,
    },
    bonusEstimate,
    checks,
  );

  // Paydays so far this year: the schedule's index (checks paid = this − checks.beforeStart).
  const periodsElapsedYtd = countPeriodsElapsed(
    input.asOfDate,
    input.payPeriod,
    input.anchorPayDate,
  );

  // ── Step 8: Next pay date and frequency label ──
  const nextPayDate = findNextPayDate(
    input.asOfDate,
    input.payPeriod,
    input.anchorPayDate,
  );
  const payFrequencyLabel = buildPayFrequencyLabel(
    input.payPeriod,
    input.payWeek,
    input.anchorPayDate,
  );

  return {
    gross,
    earnings: input.earnings,
    preTaxDeductions: amounts.preTaxDeductions,
    federalTaxableGross,
    federalWithholding: roundToCents(federalWithholding),
    ficaWages: roundToCents(ficaBase),
    ficaSS: roundToCents(amounts.ficaSS),
    ficaMedicare: roundToCents(amounts.ficaMedicare),
    postTaxDeductions: amounts.postTaxDeductions,
    netPay: amounts.netPay,
    bonusEstimate,
    extraPaycheckMonths,
    yearSchedule,
    // Paydays count the year's checks.
    periodsPerYear: yearPaydays(input),
    periodsElapsedYtd,
    periodsBeforeStart: checks.beforeStart,
    // Where the bonus falls against the job's checks (for display).
    ...bonusOnSchedule(input, bonusEstimate.bonusGross),
    nextPayDate,
    payFrequencyLabel,
    warnings,
  };
}
