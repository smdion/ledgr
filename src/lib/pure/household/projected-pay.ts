/** A job's pay as a projection grows it forward: the formula bonus, never this year's set one. */
import {
  type SalaryProfileActiveMap,
  contributionPay,
  resolveCompensation,
} from "./compensation";

/** The job's base salary, formula bonus and total. */
export function projectedJobPay(
  salaries: SalaryProfileActiveMap,
  jobId: number,
  year: number,
) {
  const pay = resolveCompensation(salaries, jobId, year);
  return {
    ...contributionPay(pay.salary, pay.terms, null),
    baseSalary: pay.salary,
    totalComp: pay.totalComp,
  };
}
