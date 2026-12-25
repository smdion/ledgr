/** A year's gross income: each person's typed income row for it, else (the current year only)
 *  their counted job's pay on the active Salary Profile, its cash other pay included. */
import { toNumber } from "@/lib/utils/numbers";
import { payCalendarDayOf } from "@/lib/utils/date";
import { findActiveJob, type JobLike } from "./profiles";
import { type SalaryProfileActiveMap, thisYearJobPay } from "./compensation";
import { jobCheckShare } from "@/lib/pure/paycheck/job-last-check";
import {
  jobEarningLines,
  yearOtherPay,
} from "@/lib/pure/paycheck/paycheck-lines";
import type { EarningLine } from "@/lib/pure/paycheck/paycheck.types";

/** One person's income for a year: salary, bonus and cash other pay (`otherCash`), and the job's
 *  other pay per check (`earnings`; none for a typed row). `recorded` false: no row and no job. */
export type PersonYearIncome = {
  salary: number;
  bonus: number;
  otherCash: number;
  earnings: readonly EarningLine[];
  recorded: boolean;
};

/** Every job's other-pay rows (paycheck_earnings). */
type EarningRows = Parameters<typeof jobEarningLines>[0];

/** A person's gross income for the year: salary, bonus and cash other pay. */
export const yearIncomeTotal = (income: PersonYearIncome) =>
  income.salary + income.bonus + income.otherCash;

const NO_INCOME: PersonYearIncome = {
  salary: 0,
  bonus: 0,
  otherCash: 0,
  earnings: [],
  recorded: false,
};

/**
 * One person's income for a year: their historical_salaries row, else (current year only) the
 * active Salary Profile entry for their active job, with its cash other pay on the job's checks
 * that year (yearOtherPay). Null when that job has no pay recorded.
 */
export function resolvePersonYearIncome(
  year: number,
  currentYear: number,
  historicalRow: { salary: string | null; bonus: string | null } | undefined,
  activeJob: (JobLike & { id: number }) | null | undefined,
  salaryProfileActiveMap: SalaryProfileActiveMap,
  earningRows: EarningRows,
): PersonYearIncome | null {
  if (historicalRow) {
    const typed = {
      salary: toNumber(historicalRow.salary),
      bonus: toNumber(historicalRow.bonus),
    };
    return { ...NO_INCOME, ...typed, recorded: true };
  }
  if (year !== currentYear || activeJob == null) return NO_INCOME;
  const pay = thisYearJobPay(
    activeJob,
    salaryProfileActiveMap,
    undefined,
    year,
  );
  const entry = salaryProfileActiveMap.get(activeJob.id);
  if (!pay || !entry) return null;
  const earnings = jobEarningLines(earningRows, activeJob.id, entry);
  const yearEnd = payCalendarDayOf(`${year}-12-31`);
  const job = { ...activeJob, anchorPayDate: entry.anchorPayDate };
  const { total } = jobCheckShare(job, entry.payPeriod, yearEnd);
  const otherCash = yearOtherPay(earnings, total).otherCashPay;
  const income = { salary: pay.salary, bonus: pay.bonusGross, otherCash };
  return { ...income, earnings, recorded: true };
}

/** The household's gross income for the year (yearIncomeTotal), and each person's
 *  (`resolvePersonYearIncome`; null adds nothing). */
export function yearGrossIncome<P extends { id: number }>(
  year: number,
  currentYear: number,
  allPeople: readonly P[],
  allJobs: (JobLike & { id: number })[],
  salaryRowByPerson: Map<
    number,
    NonNullable<Parameters<typeof resolvePersonYearIncome>[2]>
  >,
  salaryProfileActiveMap: SalaryProfileActiveMap,
  asOf: Date,
  earningRows: EarningRows,
) {
  const perPerson = allPeople.map((person) => ({
    person,
    income: resolvePersonYearIncome(
      year,
      currentYear,
      salaryRowByPerson.get(person.id),
      findActiveJob(allJobs, person.id, asOf),
      salaryProfileActiveMap,
      earningRows,
    ),
  }));
  const grossIncome = perPerson.reduce(
    (sum, { income }) => (income ? sum + yearIncomeTotal(income) : sum),
    0,
  );
  return { grossIncome, perPerson };
}
