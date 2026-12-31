/** The pay a savings rate divides by, in each view. */
import { roundToCents, sumBy } from "@/lib/utils/math";
import type { PayCalendarDay } from "@/lib/utils/date";
import type { ShownCard } from "./account-money-shares";
import {
  type JobYearPay,
  type ScheduledJob,
  paySoFarOnYearChecks,
} from "./job-year-pay";
import type { ViewMode } from "./view-mode";

type EndedJobPay = Pick<JobYearPay, "job" | "ended" | "totalComp">;

/** Ended jobs' pay this year (the cap pass's `jobPay`), beside the money it earned so far: the
 *  person's when a card of theirs holds some of it, else the joint cards' when one of them does.
 *  With no figures for its money (splitYtdActuals' `jobsOnCards`), a job's pay counts nowhere. */
export function endedPayByCard(
  jobPay: readonly EndedJobPay[],
  jobsOnCards: Record<ShownCard, ReadonlySet<number | null>>,
) {
  const { person, joint } = jobsOnCards;
  const total = (counts: (job: EndedJobPay["job"]) => boolean) => {
    const counted = jobPay.filter((js) => js.ended && counts(js.job));
    return roundToCents(sumBy(counted, (js) => js.totalComp));
  };
  return {
    ofPerson: (personId: number) =>
      total((job) => job.personId === personId && person.has(job.id)),
    ofJointCards: total((job) => !person.has(job.id) && joint.has(job.id)),
  };
}

/** Projected: the current jobs' year (each one's `totalComp`; none: $0). Year-end: that and ended
 *  jobs' pay. Year to date: their pay so far (paySoFarOnYearChecks) and ended jobs'; `day` null, in
 *  a year that hasn't begun: no pay so far. */
export function payByView(
  current: readonly { job: ScheduledJob; pay: JobYearPay }[],
  day: PayCalendarDay | null,
  endedPay: number,
): Record<ViewMode, number> {
  const yearPay = roundToCents(sumBy(current, ({ pay }) => pay.totalComp));
  const paidSoFar = day
    ? sumBy(current, ({ job, pay }) => paySoFarOnYearChecks(job, pay, day))
    : 0;
  return {
    projected: yearPay,
    blended: yearPay + endedPay,
    ytd: paidSoFar + endedPay,
  };
}
