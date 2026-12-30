/** The jobs the extra-paycheck routing editors and notes list, each with its routing. */
import { asc, eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { hasJobEnded } from "@/lib/pure/household/profiles";
import { extraPaycheckSchedule } from "@/lib/pure/paycheck/extra-paycheck-pay";
import { listPersonNames } from "@/server/data/people";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import {
  shownNetPay,
  type ShownNetPay,
} from "@/server/services/paycheck/storable-net-pay";

/** Each job that hasn't ended, the next one included (the jobs loadExtraPaycheckJobs plans for):
 *  its days, routing, schedule and person, and with `withNetPay` its net pay per check (worked
 *  out only then: the Savings panels ask, the other pages don't). */
export async function listExtraPaycheckJobs(
  db: DbOrTx,
  asOfDate: Date,
  withNetPay: boolean,
) {
  const realJobs = await db
    .select({
      id: schema.jobs.id,
      personId: schema.jobs.personId,
      employerName: schema.jobs.employerName,
      startDate: schema.jobs.startDate,
      endDate: schema.jobs.endDate,
      firstCheckEarlyYear: schema.jobs.firstCheckEarlyYear,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.isSpeculative, false))
    .orderBy(asc(schema.jobs.personId), asc(schema.jobs.id));
  const jobs = realJobs.filter((j) => !hasJobEnded(j, asOfDate));
  const people = await listPersonNames(db);
  const personMap = new Map(people.map((p) => [p.id, p.name]));
  // Prefer the routing snapshot's frozen payPeriod/anchorPayDate so job corrections
  // don't change saved rules; without one, resolve live from the active Salary
  // Profile entry. `null` = no snapshot AND no active entry for this job.
  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(db, null);
  const netPays = new Map<number, ShownNetPay>();
  if (withNetPay)
    for (const { id } of jobs)
      netPays.set(id, await shownNetPay(db, id, asOfDate));
  return jobs.map((j) => {
    const entry = salaryProfileActiveMap.get(j.id);
    const extraPaycheckRouting = entry?.extraPaycheckRouting ?? null;
    const netPay = netPays.get(j.id);
    return {
      ...j,
      ...(netPay ? { netPay } : {}),
      extraPaycheckRouting,
      ...extraPaycheckSchedule(extraPaycheckRouting, entry),
      personName: personMap.get(j.personId) ?? "Unknown",
    };
  });
}
