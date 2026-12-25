/** A year's gross income, as closing a year estimates it and the live year-end row shows it. */
import { eq } from "drizzle-orm";
import { findActiveJob } from "@/lib/pure/household/profiles";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { getAllPeople } from "@/server/data/people";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { yearGrossIncome } from "@/lib/pure/household/year-income";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";

/** `year`'s gross income (`yearGrossIncome`): each person's historical_salaries row for the year,
 *  else (the as-of year only) their current job's pay on the active Salary Profile (`salaries`),
 *  cash other pay included. `unpaid`: each counted job with no pay recorded. */
export async function loadYearGross(
  db: DbOrTx,
  salaries: SalaryProfileActiveMap,
  asOf: Date,
  year = asOf.getFullYear(),
) {
  // One after another: finalizing reads them inside its transaction.
  const rows = await db
    .select()
    .from(schema.historicalSalaries)
    .where(eq(schema.historicalSalaries.year, year));
  const people = await getAllPeople(db);
  const jobs = await db.select().from(schema.jobs).orderBy(schema.jobs.id);
  const earnings = await listPaycheckEarnings(db);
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
  return { ...income, jobs, unpaid };
}
