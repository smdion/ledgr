/** A year's gross income: each person's typed income row for it, else (the current year only) what
 *  every job they hold in it pays, on the active Salary Profile, its cash other pay included. */
import { toNumber } from "@/lib/utils/numbers";
import { payCalendarDayOf } from "@/lib/utils/date";
import { sumBy } from "@/lib/utils/math";
import { type JobLike, jobsInYear } from "./profiles";
import { type SalaryProfileActiveMap, thisYearJobPay } from "./compensation";
import {
  type EndedJobTerms,
  jobPayThrough,
  type PayJob,
} from "@/lib/pure/paycheck/ended-job-pay";
import type { FirstCheckEarly } from "@/lib/pure/paycheck/pay-periods-in-year";
import { jobEarningLines } from "@/lib/pure/paycheck/paycheck-lines";

/** A job held in the year, on its Salary Profile entry: its dates and pay calendar, and its pay. */
export type YearJob = { job: PayJob; terms: EndedJobTerms };

/** One person's income for a year: the salary, bonus and cash other pay (`otherCash`) paid in it. */
export type PersonYearIncome = {
  salary: number;
  bonus: number;
  otherCash: number;
  /** False: no row and no job. */
  recorded: boolean;
  /** From a typed row, not from `jobs`. */
  typed: boolean;
  /** A job held in the year has no pay on the Salary Profile, so the figures leave it out. */
  missingPay: boolean;
  /** The jobs held in the year that have pay. */
  jobs: readonly YearJob[];
};

/** Every job's other-pay rows (paycheck_earnings). */
type EarningRows = Parameters<typeof jobEarningLines>[0];

/** A person's gross income for the year: the salary paid, bonus and cash other pay. */
export const yearIncomeTotal = (income: PersonYearIncome) =>
  income.salary + income.bonus + income.otherCash;

/** A job as stored: what its checks in the year are counted from, beside its entry. */
type StoredJob = JobLike & FirstCheckEarly & { id: number };

/** A job on its Salary Profile entry (YearJob), or null when no pay is recorded for it. */
function yearJobOf(
  { id, startDate, endDate, firstCheckEarlyYear }: StoredJob,
  salaryProfileActiveMap: SalaryProfileActiveMap,
  earningRows: EarningRows,
  year: number,
): YearJob | null {
  const pay = thisYearJobPay({ id }, salaryProfileActiveMap, undefined, year);
  const entry = salaryProfileActiveMap.get(id);
  if (!pay || !entry) return null;
  const { salary, bonusGross } = pay;
  const earnings = jobEarningLines(earningRows, id, entry);
  return {
    job: { ...entry, startDate, endDate, firstCheckEarlyYear },
    terms: { salary, bonusGross, earnings },
  };
}

/**
 * One person's income for a year: their historical_salaries row, else (current year only) what
 * each job they hold in it pays from its first day to its last, as Paycheck and Taxes count the
 * year (`jobPayThrough`). Null when none of those jobs has pay recorded.
 */
export function resolvePersonYearIncome(
  year: number,
  currentYear: number,
  historicalRow: { salary: string | null; bonus: string | null } | undefined,
  personJobs: readonly StoredJob[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  earningRows: EarningRows,
): PersonYearIncome | null {
  const held =
    year === currentYear
      ? personJobs.map((job) =>
          yearJobOf(job, salaryProfileActiveMap, earningRows, year),
        )
      : [];
  const jobs = held.filter((job) => job !== null);
  if (historicalRow)
    return {
      salary: toNumber(historicalRow.salary),
      bonus: toNumber(historicalRow.bonus),
      otherCash: 0,
      recorded: true,
      typed: true,
      missingPay: false,
      jobs,
    };
  if (held.length > 0 && jobs.length === 0) return null;
  const yearEnd = payCalendarDayOf(`${year}-12-31`);
  const pays = jobs.map(({ job, terms }) => jobPayThrough(job, terms, yearEnd));
  return {
    salary: sumBy(pays, (pay) => pay.salary),
    bonus: sumBy(pays, (pay) => pay.bonus),
    otherCash: sumBy(pays, (pay) => pay.otherCashPay),
    recorded: jobs.length > 0,
    typed: false,
    missingPay: jobs.length < held.length,
    jobs,
  };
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
  allJobs: readonly StoredJob[],
  salaryRowByPerson: Map<
    number,
    NonNullable<Parameters<typeof resolvePersonYearIncome>[2]>
  >,
  salaryProfileActiveMap: SalaryProfileActiveMap,
  earningRows: EarningRows,
) {
  const perPerson = allPeople.map((person) => ({
    person,
    income: resolvePersonYearIncome(
      year,
      currentYear,
      salaryRowByPerson.get(person.id),
      jobsInYear(allJobs, person.id, year),
      salaryProfileActiveMap,
      earningRows,
    ),
  }));
  const grossIncome = sumBy(perPerson, ({ income }) =>
    income ? yearIncomeTotal(income) : 0,
  );
  return { grossIncome, perPerson };
}
