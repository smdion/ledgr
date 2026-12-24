/** A job's pay as a projection grows it forward: the formula bonus, never this year's set one. */
import {
  type SalaryProfileActiveMap,
  contributionPay,
  countedPay,
  resolveCompensation,
} from "./compensation";

/** The job's base salary, formula bonus and total. One with no pay recorded counts as $0
 *  (`countedPay`), so the page that shows the result names the job. */
export function projectedJobPay(
  salaries: SalaryProfileActiveMap,
  jobId: number,
  year: number,
) {
  const pay = countedPay(resolveCompensation(salaries, jobId, year));
  return {
    ...contributionPay(pay.salary, pay.terms, null),
    baseSalary: pay.salary,
    totalComp: pay.totalComp,
  };
}
