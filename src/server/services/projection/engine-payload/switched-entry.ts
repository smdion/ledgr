import type { SalaryEntry } from "@/lib/db/shapes/salary-entry-defaults";

type NonCompField =
  | "payPeriod"
  | "payWeek"
  | "anchorPayDate"
  | "budgetPeriodsPerMonth"
  | "w4FilingStatus"
  | "w4Box2cChecked"
  | "additionalFedWithholding"
  | "bonusMonth"
  | "bonusDayOfMonth";

/** A job's pay under the switched Salary Profile, whose entry `own` holds its pay and bonus. A
 *  non-comp field (schedule, W-4, bonus date) it leaves null is read from the `live` entry. */
export function switchedEntry(
  own: SalaryEntry | undefined,
  live: SalaryEntry | undefined,
): SalaryEntry | undefined {
  if (!own) return undefined;
  const nonComp = <K extends NonCompField>(field: K): SalaryEntry[K] =>
    own[field] ?? live?.[field] ?? own[field];
  return {
    salary: own.salary,
    bonusPercent: own.bonusPercent,
    bonusMultiplier: own.bonusMultiplier,
    monthsInBonusYear: own.monthsInBonusYear,
    // Never carry a current-year pin into projection/contribution
    // math — see SalaryEntry.bonusOverride's docblock.
    bonusOverride: null,
    // Absent is an answer (`DEFAULT_SALARY_DIVISOR`), not a blank to fill from the live entry.
    salaryDivisor: own.salaryDivisor,
    payPeriod: nonComp("payPeriod"),
    payWeek: nonComp("payWeek"),
    anchorPayDate: nonComp("anchorPayDate"),
    budgetPeriodsPerMonth: nonComp("budgetPeriodsPerMonth"),
    w4FilingStatus: nonComp("w4FilingStatus"),
    w4Box2cChecked: nonComp("w4Box2cChecked"),
    // Absent is an answer (none claimed), not a blank to fill from the live entry.
    w4CreditsPerYear: own.w4CreditsPerYear,
    additionalFedWithholding: nonComp("additionalFedWithholding"),
    bonusMonth: nonComp("bonusMonth"),
    bonusDayOfMonth: nonComp("bonusDayOfMonth"),
    extraPaycheckRouting: null,
  };
}
