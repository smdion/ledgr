/** What a Salary Profile pays one person in a year. */
import type { SalaryEntryMap } from "@/lib/pure/household/compensation";
import {
  type JobDates,
  monthsAtWork,
  monthsHeld,
  wholeYear,
} from "@/lib/pure/household/job-pay";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";

/** The yearly salary `salaries` pays `personId` in `year`, in today's dollars: each of its jobs for
 *  the months held, over the months with any of them, as the engine's pay counts a job change
 *  (`payRateSteps`). Two jobs held together add up. 0 when it has no pay for them that year. */
export function personSalaryInYear(
  salaries: SalaryEntryMap,
  jobs: readonly (JobDates & {
    id: number;
    personId: number;
    isSpeculative: boolean;
  })[],
  personId: number,
  year: number,
): number {
  const months = wholeYear(year);
  const paid = jobs.flatMap((job) => {
    const entry = salaries[String(job.id)];
    return entry && job.personId === personId && !job.isSpeculative
      ? [{ job, salary: entry.salary }]
      : [];
  });
  const earned = sumBy(
    paid,
    ({ job, salary }) => salary * monthsHeld(job, months),
  );
  const worked = monthsAtWork(
    paid.map(({ job }) => job),
    months,
  );
  return roundToCents(safeDivide(earned, worked, 0));
}
