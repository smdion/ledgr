/** A job's pay for the year as the limits read it, and the keys of a plan's total limit. The total
 *  limit (IRC 415(c)) sizes the after-tax room alone; no contribution is held to it. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
} from "@/lib/config/account-types";

type JobPay = {
  job: { id: number };
  salary: number;
  totalComp?: number;
  limitPay?: number;
  /** The job ended before the date: its plan's money is already in. */
  ended?: true;
};

/** A job's compensation for the year (IRC 219(f)(1), 415(c)(3)): its `limitPay` when known, else
 *  salary + bonus, else salary. */
export const jobPay = (js: JobPay) => js.limitPay ?? js.totalComp ?? js.salary;

/** Whether the job ended before the date, so its rows' money is already in. */
export const jobEnded = (
  jobId: number | null,
  jobSalaries: readonly JobPay[],
): boolean =>
  jobId !== null &&
  jobSalaries.some((js) => js.job.id === jobId && js.ended === true);

/** The 415(c) keys of a plan type (its annual-additions limit), or undefined when it has none. */
export function additionsKeys(type: string) {
  const category = categoriesWithIrsLimit().find((c) => c === type);
  const keys = category && getAccountTypeConfig(category).irsLimitKeys;
  return keys?.totalAdditions
    ? { ...keys, totalAdditions: keys.totalAdditions }
    : undefined;
}
