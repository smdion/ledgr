/** A year's gross income, as finalizing records it and the live year-end row shows it. */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import {
  grossIncomeMissingPayRefusal,
  pastYearMissingPayRefusal,
} from "@/lib/config/display-labels/pay";
import { findActiveJob, workedInYear } from "@/lib/pure/household/profiles";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { getAllPeople } from "@/server/data/people";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { yearGrossIncome } from "@/lib/pure/investments/finalize-year";

/** `year`'s gross income (`yearGrossIncome`): each person's historical_salaries row for the year,
 *  else (the as-of year only) their current job's pay on the active Salary Profile (`salaries`).
 *  `people`: the household's, read with it. `unpaid`: each counted job with no pay recorded. */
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
  const byPerson = new Map(rows.map((r) => [r.personId, r]));
  const income = yearGrossIncome(
    year,
    asOf.getFullYear(),
    people,
    jobs,
    byPerson,
    salaries,
    asOf,
  );
  const unpaid = income.perPerson.flatMap(({ person, income: pay }) =>
    pay === null ? [findActiveJob(jobs, person.id, asOf)!] : [],
  );
  return { ...income, people, jobs, unpaid };
}

/** loadYearGross for a save that records it, refused while the total would leave pay out for good:
 *  a past year names each person who held a job in it and has no salary recorded for it; this year
 *  names each counted job with no pay recorded, once some pay is. */
export async function loadYearGrossToRecord(
  ...request: Parameters<typeof loadYearGross>
) {
  const gross = await loadYearGross(...request);
  const [, , asOf, year = asOf.getFullYear()] = request;
  const unrecorded = gross.perPerson.filter(
    ({ person, income }) =>
      year < asOf.getFullYear() &&
      !income?.recorded &&
      workedInYear(gross.jobs, person.id, year),
  );
  if (unrecorded.length > 0)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: pastYearMissingPayRefusal(
        unrecorded.map(({ person }) => person.name),
        year,
      ),
    });
  if (gross.anyIncomeRecorded && gross.unpaid.length > 0)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: grossIncomeMissingPayRefusal(
        gross.unpaid.map((job) => job.employerName),
        year,
      ),
    });
  return gross;
}
