/** A year of one paycheck at that year's pay, before income tax: the year's tax takes that. */
import type { PaycheckInput } from "./paycheck.types";
import { checkAmounts } from "./per-check";
import { isPreTax } from "./taxable-wages";
import { salaryDivisor } from "./year-paydays";
import { roundToCents, sumBy } from "../../utils/math";

/** The paycheck at `scale` times its pay and other pay for a whole year (formula bonus), saving
 *  `hsa` from regular checks in place of its rows: HSA payroll money leaves Social Security and
 *  Medicare wages. The Social Security wage base × `limitsGrowth`. Its rates and deductions stay. */
export function paycheckAtPay(
  input: PaycheckInput,
  scale: number,
  hsa: number,
  limitsGrowth: number,
): PaycheckInput {
  const table = input.taxBrackets;
  return {
    ...input,
    // Additional Medicare's threshold is set in law, not indexed.
    taxBrackets: {
      ...table,
      socialSecurityWageBase: table.socialSecurityWageBase * limitsGrowth,
    },
    annualSalary: input.annualSalary * scale,
    // Other pay is held as a share of salary, as the year's wages hold it.
    earnings: input.earnings.map((e) => ({ ...e, amount: e.amount * scale })),
    bonusOverride: null,
    startDate: null,
    endDate: null,
    contributionAccounts: [
      {
        name: "HSA saving",
        annualContribution: hsa,
        perPeriodContribution: hsa / salaryDivisor(input),
        rateOfGross: null,
        taxTreatment: "hsa",
        isPayrollDeducted: true,
        fromBonus: false,
        group: "retirement",
        employerMatch: 0,
        employerMatchOnBonus: 0,
        employerMatchTaxTreatment: "pre_tax",
        ficaExemptAnnualCap: Infinity,
      },
    ],
  };
}

/** A year of the paycheck (its checks and bonus check) before income tax and contributions:
 *  `beforeIncomeTax`, its cash pay less payroll tax and deductions; `payrollTax`, Social Security
 *  and Medicare; `deductions`, its deductions less its other cash pay; `preTaxDeductions`, those
 *  that leave federal wages. */
export function yearBeforeIncomeTax(input: PaycheckInput) {
  const check = checkAmounts(input);
  const checks = salaryDivisor(input);
  const { bonusGross, bonusFica } = check.bonusEstimate;
  const payrollTax = roundToCents(
    (roundToCents(check.ficaSS) + roundToCents(check.ficaMedicare)) * checks +
      bonusFica,
  );
  const lines = sumBy(input.deductions, (d) => d.amount) * checks;
  const otherPay =
    sumBy(
      input.earnings.filter((e) => e.isCash),
      (e) => e.amount,
    ) * checks;
  const preTax = input.deductions.filter((d) => isPreTax(d.taxTreatment));
  return {
    beforeIncomeTax: roundToCents(
      check.gross * checks + bonusGross - payrollTax - lines,
    ),
    payrollTax,
    deductions: roundToCents(lines - otherPay),
    preTaxDeductions: roundToCents(sumBy(preTax, (d) => d.amount) * checks),
  };
}
