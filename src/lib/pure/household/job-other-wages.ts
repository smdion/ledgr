/** Each planned job's federally taxable other pay for a full year of its checks: the engine's
 *  `PlanJob.otherWages`, which it holds as a share of the job's pay. */
import { getPeriodsPerYear } from "@/lib/config/pay-periods";
import { roundToCents } from "@/lib/utils/math";
import { yearOtherPay } from "@/lib/pure/paycheck/paycheck-lines";
import type { EndedJobComp } from "./work-months";

/** By job id, its other pay over a year of checks (cash or imputed, by its federal tax flag).
 *  `unsalaried`: a job with other pay and no salary to hold it as a share of, which counts none. */
export function jobOtherWages<J extends { id: number }>(
  jobs: readonly J[],
  compOf: (jobId: number) => EndedJobComp | undefined,
): { byJob: Map<number, number>; unsalaried: J[] } {
  const paid = jobs.flatMap((job) => {
    const comp = compOf(job.id);
    if (!comp) return [];
    const checks = getPeriodsPerYear(comp.calendar.payPeriod);
    const amount = yearOtherPay(comp.earnings, checks).otherFederalTaxable;
    return amount > 0 ? [{ job, amount, salary: comp.salary }] : [];
  });
  return {
    byJob: new Map(
      paid
        .filter((p) => p.salary > 0)
        .map((p) => [p.job.id, roundToCents(p.amount)]),
    ),
    unsalaried: paid.filter((p) => p.salary <= 0).map((p) => p.job),
  };
}
