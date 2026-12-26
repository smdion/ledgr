/** A year's gross income, as closing a year estimates it and the live year-end row shows it. */
import { eq } from "drizzle-orm";
import { findActiveJob, type JobLike } from "@/lib/pure/household/profiles";
import * as schema from "@/lib/db/schema";
import { getAllPeople } from "@/server/data/people";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import {
  jobYearIncomeTotal,
  yearGrossIncome,
} from "@/lib/pure/household/year-income";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import type { RequestScope } from "@/server/data/request-scope";

/** `year`'s gross income (`yearGrossIncome`): each person's historical_salaries row for the year,
 *  else (the as-of year only) their current job's pay on the active Salary Profile (`salaries`).
 *  `unpaid`: jobs with no pay; `jobPay`: a job's own year (jobYearIncomeTotal). */
export async function loadYearGross(
  scope: Pick<RequestScope, "db" | "load">,
  salaries: SalaryProfileActiveMap,
  asOf: Date,
  year = asOf.getFullYear(),
) {
  const { db } = scope;
  // One after another: finalizing reads them inside its transaction.
  const rows = await db
    .select()
    .from(schema.historicalSalaries)
    .where(eq(schema.historicalSalaries.year, year));
  const people = await scope.load(getAllPeople);
  const jobs = await db.select().from(schema.jobs).orderBy(schema.jobs.id);
  const earnings = await scope.load(listPaycheckEarnings);
  const byPerson = new Map(rows.map((r) => [r.personId, r]));
  const income = yearGrossIncome(
    year,
    asOf.getFullYear(),
    people,
    jobs,
    byPerson,
    salaries,
    asOf,
    earnings,
  );
  const unpaid = income.perPerson.flatMap(({ person, income: pay }) =>
    pay === null ? [findActiveJob(jobs, person.id, asOf)!] : [],
  );
  const jobPay = (job: JobLike & { id: number }) =>
    jobYearIncomeTotal(year, asOf.getFullYear(), job, salaries, earnings);
  return { ...income, jobs, unpaid, jobPay };
}
