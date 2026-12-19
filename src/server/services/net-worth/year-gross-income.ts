/** A year's gross income, as finalizing records it and the live year-end row shows it. */
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { grossIncomeMissingPayRefusal } from "@/lib/config/display-labels/pay";
import { findActiveJob } from "@/lib/pure/household/profiles";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { getAllPeople } from "@/server/data/people";
import type { SalaryProfileActiveMap } from "@/lib/pure/household/compensation";
import { yearGrossIncome } from "@/lib/pure/investments/finalize-year";

/** `year`'s gross income (`yearGrossIncome`): each person's historical_salaries row for the year,
 *  else (the as-of year only) their current job's pay on the active Salary Profile (`salaries`).
 *  `people`: the household's, read with it. */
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
  return { ...income, people, jobs };
}

/** loadYearGross for a save that records it: refused, naming each job, while some pay is
 *  recorded but a counted job's isn't, since the total would leave that job out for good. */
export async function loadYearGrossToRecord(
  ...request: Parameters<typeof loadYearGross>
) {
  const gross = await loadYearGross(...request);
  const [, , asOf, year = asOf.getFullYear()] = request;
  const unpaid = gross.perPerson.flatMap(({ person, income }) =>
    income === null ? [findActiveJob(gross.jobs, person.id, asOf)!] : [],
  );
  if (gross.anyIncomeRecorded && unpaid.length > 0)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: grossIncomeMissingPayRefusal(
        unpaid.map((job) => job.employerName),
        year,
      ),
    });
  return gross;
}
