/** A year's take-home from one paycheck at that year's pay: what a working year's pay brings home. */
import type { ContributionAccountInput, PaycheckInput } from "./paycheck.types";
import { checkAmounts } from "./per-check";
import { salaryDivisor } from "./year-paydays";
import { roundToCents, sumBy } from "../../utils/math";

/** One payroll line of a year's saving, taken from the regular checks only. */
function savingLine(
  name: string,
  annual: number,
  checks: number,
  taxTreatment: "pre_tax" | "hsa",
  /** Null: FICA wages; Infinity: out of FICA wages in full. */
  ficaExemptAnnualCap: number | null,
): ContributionAccountInput {
  return {
    name,
    annualContribution: annual,
    perPeriodContribution: annual / checks,
    rateOfGross: null,
    taxTreatment,
    isPayrollDeducted: true,
    fromBonus: false,
    group: "retirement",
    employerMatch: 0,
    employerMatchOnBonus: 0,
    employerMatchTaxTreatment: "pre_tax",
    ficaExemptAnnualCap,
  };
}

/** The paycheck at `scale` times its pay and other pay for a whole year (formula bonus), saving
 *  the year's own `saving` from regular checks in place of its rows; the withholding table's
 *  dollar amounts × `growth.table`, the limits' × `growth.limits`. Its rates and deductions stay.
 *  W-4 Step 3 stays in today's dollars, as Step 4(c) does, × the `creditsShare` still claimed. */
export function paycheckAtPay(
  input: PaycheckInput,
  scale: number,
  saving: { preTax: number; hsa: number },
  growth: { table: number; limits: number },
  creditsShare: number,
): PaycheckInput {
  const checks = salaryDivisor(input);
  const table = input.taxBrackets;
  return {
    ...input,
    // Additional Medicare's threshold is set in law, not indexed.
    taxBrackets: {
      ...table,
      brackets: table.brackets.map((b) => ({
        min: b.min * growth.table,
        max: b.max === null ? null : b.max * growth.table,
        rate: b.rate,
      })),
      standardDeduction: table.standardDeduction * growth.limits,
      w4Adjustment: table.w4Adjustment * growth.table,
      socialSecurityWageBase: table.socialSecurityWageBase * growth.limits,
    },
    w4CreditsPerYear: input.w4CreditsPerYear * creditsShare,
    annualSalary: input.annualSalary * scale,
    // Other pay is held as a share of salary, as the year's wages hold it.
    earnings: input.earnings.map((e) => ({ ...e, amount: e.amount * scale })),
    bonusOverride: null,
    startDate: null,
    endDate: null,
    contributionAccounts: [
      // Pre-tax deferrals stay FICA wages; HSA payroll money leaves them too.
      savingLine("Pre-tax saving", saving.preTax, checks, "pre_tax", null),
      savingLine("HSA saving", saving.hsa, checks, "hsa", Infinity),
    ],
  };
}

/** A year of the paycheck (its checks and bonus check): `takeHome`, net plus its contributions
 *  (the caller takes the year's own); `withheld`, federal tax, Social Security and Medicare;
 *  `deductions`, its other deductions less its other cash pay. */
export function yearTakeHome(input: PaycheckInput) {
  const check = checkAmounts(input);
  const checks = salaryDivisor(input);
  const contributions = sumBy(
    input.contributionAccounts.filter((a) => a.isPayrollDeducted),
    (a) => roundToCents(a.perPeriodContribution),
  );
  const taxes = [check.federalWithholding, check.ficaSS, check.ficaMedicare];
  const bonus = check.bonusEstimate;
  return {
    takeHome: roundToCents(
      (check.netPay + contributions) * checks +
        bonus.bonusNet +
        bonus.bonusContributions,
    ),
    withheld: roundToCents(
      sumBy(taxes, roundToCents) * checks +
        bonus.bonusFederalWithholding +
        bonus.bonusFica,
    ),
    deductions: roundToCents(
      (sumBy(input.deductions, (d) => d.amount) -
        sumBy(
          input.earnings.filter((e) => e.isCash),
          (e) => e.amount,
        )) *
        checks,
    ),
  };
}
