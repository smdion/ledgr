/** The pay a savings rate divides by, in each view. */
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import type { ShownCard } from "./account-money-shares";
import type { JobYearPay } from "./cap-request";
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

/** Projected: the current job's pay on its checks this year (`yearPay`). Year-end: that and the
 *  ended jobs' pay. Year to date: the pay so far, $0 before the first check; the Year-end pay
 *  where the view shows the planned year instead of money so far (`showsMoneySoFar` false). */
export function payByView(
  current: { yearPay: number; checksPaid: number; checks: number },
  endedPay: number,
  showsMoneySoFar: boolean,
): Record<ViewMode, number> {
  const { yearPay, checksPaid, checks } = current;
  const yearEnd = yearPay + endedPay;
  const soFar = yearPay * safeDivide(checksPaid, checks, 0) + endedPay;
  return {
    projected: yearPay,
    blended: yearEnd,
    ytd: showsMoneySoFar ? soFar : yearEnd,
  };
}
