/** A full year at today's rate: what Budget & Spending measures a yearly budget against. */
import { filterActiveJobs } from "../household/profiles";
import type { CapJob } from "../contributions/job-year-pay";
import type { PayCalendarDay } from "../../utils/date";
import { utcDayOf } from "../../utils/date";
import { payCalendarOf } from "./pay-periods-in-year";

/** The jobs held on `day`, each as if held from January 1 to December 31. Its paydays stay its own:
 *  a job with no known payday counts them from the day it really started. */
export function fullYearJobs<J extends CapJob>(
  jobs: readonly J[],
  day: PayCalendarDay,
): J[] {
  const newYear = `${day.getFullYear()}-01-01`;
  return filterActiveJobs(jobs, day).map((job) => ({
    ...job,
    anchorPayDate: utcDayOf(payCalendarOf(job).anchor),
    startDate: job.startDate < newYear ? job.startDate : newYear,
    endDate: null,
  }));
}
