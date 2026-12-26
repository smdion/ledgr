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

/** Projected: the current job's year (its `totalComp`; none: $0). Year-end: that and ended jobs'
 *  pay. Year to date: its pay so far (paySoFarOnYearChecks) and ended jobs'; the Year-end pay
 *  where the view shows the planned year, not money so far (`showsMoneySoFar` false). */
export function payByView(
  current: { job: ScheduledJob; pay: JobYearPay } | null,
  day: PayCalendarDay,
  endedPay: number,
  showsMoneySoFar: boolean,
): Record<ViewMode, number> {
  const yearPay = roundToCents(current ? current.pay.totalComp : 0);
  const paidSoFar = current
    ? paySoFarOnYearChecks(current.job, current.pay, day)
    : 0;
  const yearEnd = yearPay + endedPay;
  const soFar = paidSoFar + endedPay;
  return {
    projected: yearPay,
    blended: yearEnd,
    ytd: showsMoneySoFar ? soFar : yearEnd,
  };
}
