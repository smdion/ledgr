/** A year's gross income: each person's typed income row for it, else (the current year only)
 *  their counted job's pay on the active Salary Profile, its cash other pay included. */
import { toNumber } from "@/lib/utils/numbers";
import { payCalendarDayOf } from "@/lib/utils/date";
import { findActiveJob, type JobLike } from "./profiles";
import { type SalaryProfileActiveMap, thisYearJobPay } from "./compensation";
import { jobChecksThisYear } from "@/lib/pure/paycheck/job-last-check";
import { jobScheduleDates } from "@/lib/pure/paycheck/paycheck-input";
import { payOnChecks } from "@/lib/pure/paycheck/ended-job-pay";
import { salaryDivisor, yearPaydays } from "@/lib/pure/paycheck/year-paydays";
import {
  jobEarningLines,
  yearOtherPay,
} from "@/lib/pure/paycheck/paycheck-lines";
import type { EarningLine } from "@/lib/pure/paycheck/paycheck.types";

/** One person's income for a year: salary, what it pays that year (`salaryPaid`), bonus, cash other
 *  pay (`otherCash`) and the job's other pay per check (`earnings`; none for a typed row). */
export type PersonYearIncome = {
  salary: number;
  /** The salary on the year's paydays: one check more in a 27- or 53-payday year on the default
   *  divisor. A typed row's salary as typed. */
  salaryPaid: number;
  bonus: number;
  otherCash: number;
  earnings: readonly EarningLine[];
  /** False: no row and no job. */
  recorded: boolean;
};

/** Every job's other-pay rows (paycheck_earnings). */
type EarningRows = Parameters<typeof jobEarningLines>[0];

/** A person's gross income for the year: the salary paid, bonus and cash other pay. */
export const yearIncomeTotal = (income: PersonYearIncome) =>
  income.salaryPaid + income.bonus + income.otherCash;

const NO_INCOME: PersonYearIncome = {
  salary: 0,
  salaryPaid: 0,
  bonus: 0,
  otherCash: 0,
  earnings: [],
  recorded: false,
};

/**
 * One person's income for a year: their historical_salaries row, else (current year only) their
 * active job's Salary Profile pay: salary on every payday (payOnChecks), cash other pay on the
 * job's own paydays (yearOtherPay). Null when that job has no pay recorded.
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
    return { ...NO_INCOME, ...typed, salaryPaid: typed.salary, recorded: true };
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
  const { anchorPayDate, payPeriod } = entry;
  const job = { ...activeJob, anchorPayDate, payPeriod };
  const calendar = {
    asOfDate: yearEnd,
    payPeriod: entry.payPeriod,
    ...(entry.salaryDivisor ? { salaryDivisor: entry.salaryDivisor } : {}),
    ...jobScheduleDates(job),
  };
  // Every payday of the year prices the salary, each check its divisor's share; the job's own
  // paydays price its other pay.
  const terms = { salary: pay.salary, bonusGross: 0, earnings: [] };
  const paydays = yearPaydays(calendar);
  const divisor = salaryDivisor(calendar);
  const salaryPaid = payOnChecks(terms, paydays, divisor, false).salary;
  const { total } = jobChecksThisYear(calendar);
  const otherCash = yearOtherPay(earnings, total).otherCashPay;
  const income = { salary: pay.salary, bonus: pay.bonusGross, otherCash };
  return { ...income, salaryPaid, earnings, recorded: true };
}

/** Each person's salary and bonus in every year, as Historical shows them: a past year's typed row,
 *  then `currentYear`'s incomes (`yearGrossIncome`). `recorded` is false for one with no job or row. */
export function personPayByYear(
  rows: readonly {
    personId: number;
    year: number;
    salary: string;
    bonus: string;
  }[],
  currentYear: number,
  perPerson: readonly {
    person: { id: number };
    income: Pick<PersonYearIncome, "salary" | "bonus" | "recorded"> | null;
  }[],
) {
  const past = rows
    .filter((row) => row.year !== currentYear)
    .map(({ personId, year, salary, bonus }) => ({
      personId,
      year,
      salary: toNumber(salary),
      bonus: toNumber(bonus),
      recorded: true,
    }));
  const current = perPerson.flatMap(({ person, income }) => {
    if (!income) return [];
    const { salary, bonus, recorded } = income;
    return [
      { personId: person.id, year: currentYear, salary, bonus, recorded },
    ];
  });
  return [...past, ...current];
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
