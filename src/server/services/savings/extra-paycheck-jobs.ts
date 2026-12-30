/** The jobs the extra-paycheck routing editors and notes list, each with its routing. */
import { hasJobEnded } from "@/lib/pure/household/profiles";
import { listJobs, listPersonNames } from "@/server/data/people";
import type { RequestScope } from "@/server/data/request-scope";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import { shownNetPay } from "@/server/services/paycheck/job-net-pay";

/** Each real job that hasn't ended, the next one included (the jobs loadExtraPaycheckJobs plans
 *  for): its days, person, and routing and schedule from the active Salary Profile (null with no
 *  entry). `netPay`, its net pay per check today, is worked out for a job with routing rules, and
 *  with `withNetPay` for every job (the Savings editor asks). */
export async function listExtraPaycheckJobs(
  scope: RequestScope,
  withNetPay: boolean,
) {
  const [allJobs, people, entries] = await Promise.all([
    scope.load(listJobs),
    scope.load(listPersonNames),
    scope.load(loadEffectiveSalaryProfile),
  ]);
  const jobs = allJobs
    .filter((j) => !j.isSpeculative && !hasJobEnded(j, scope.asOf))
    .sort((a, b) => a.personId - b.personId || a.id - b.id);
  return Promise.all(
    jobs.map(async (j) => {
      const entry = entries.get(j.id);
      const extraPaycheckRouting = entry?.extraPaycheckRouting ?? null;
      const routed =
        extraPaycheckRouting !== null && extraPaycheckRouting.rules.length > 0;
      return {
        id: j.id,
        personId: j.personId,
        employerName: j.employerName,
        startDate: j.startDate,
        endDate: j.endDate,
        firstCheckEarlyYear: j.firstCheckEarlyYear,
        ...(withNetPay || routed
          ? { netPay: await shownNetPay(scope, j.id) }
          : {}),
        extraPaycheckRouting,
        payPeriod: entry?.payPeriod ?? null,
        anchorPayDate: entry?.anchorPayDate ?? null,
        personName: people.find((p) => p.id === j.personId)?.name ?? "Unknown",
      };
    }),
  );
}
