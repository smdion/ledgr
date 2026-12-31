/** Whether a job is held in a year, and the job a contribution's part of a year follows. */
import type { JobLike } from "@/lib/pure/household/profiles";
import { rowYearLeft } from "@/lib/pure/paycheck/job-last-check";
import type { PayCalendarDay } from "@/lib/utils/date";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { CapJob } from "./job-year-pay";
import { rowCoveredChecks } from "./row-checks";
import { type JobRef, rowPaySchedule } from "./row-pay";

/** A job's stored date as its calendar day. */
export const dayOf = (date: string | Date) =>
  typeof date === "string" ? date.slice(0, 10) : calendarDateOf(date);

/** Whether a job is held on any day of `year` (a what-if job never is). */
export function heldInYear(job: JobLike, year: number): boolean {
  return (
    !job.isSpeculative &&
    dayOf(job.startDate) <= `${year}-12-31` &&
    (!job.endDate || dayOf(job.endDate) >= `${year}-01-01`)
  );
}

/** The job a row's part year follows (rowPaySchedule's): its checks, or its months in a split
 *  retirement year. None for a row with no job of its own once its person's job ends in `year`: that
 *  row is a yearly amount, by months. */
export function partYearJob<J extends JobRef & JobLike>(
  row: Parameters<typeof rowPaySchedule>[0],
  jobs: readonly J[],
  year: number,
): J | undefined {
  const { job } = rowPaySchedule(row, jobs);
  const ends = job?.endDate != null && dayOf(job.endDate) <= `${year}-12-31`;
  return row.jobId === null && ends ? undefined : job;
}

/** A row's year still to come (rowYearLeft) on the job whose checks it counts (partYearJob). */
export function yearLeft(
  row: Parameters<typeof rowPaySchedule>[0],
  jobs: readonly CapJob[],
  asOf: PayCalendarDay,
  periodsPerYear: number,
) {
  const job = partYearJob(row, jobs, asOf.getFullYear());
  const covered = rowCoveredChecks(row, job, asOf);
  return rowYearLeft(job, asOf, periodsPerYear, covered);
}
