/** A job's pay as the cap pass reads it: on a year of its checks, or on its checks this tax year
 *  and so far (payOnChecks), with its other pay. */
import type { CapRequestHousehold } from "./cap-pass";
import type { JobRef } from "./contribution-rows";
import type { CapJobPay } from "./this-year-amounts";
import { type JobLike, hasJobEnded } from "@/lib/pure/household/profiles";
import {
  type JobForPaycheckInput,
  jobCheckBasis,
  jobScheduleDates,
} from "@/lib/pure/paycheck/paycheck-input";
import { jobChecksThisYear } from "@/lib/pure/paycheck/job-last-check";
import { bonusCheckNumber } from "@/lib/pure/paycheck/bonus-check";
import { jobPayThrough, payOnChecks } from "@/lib/pure/paycheck/ended-job-pay";
import type { jobEarningLines } from "@/lib/pure/paycheck/paycheck-lines";
import type { EarningLine } from "@/lib/pure/paycheck/paycheck.types";
import { getPeriodsPerYear } from "@/lib/config/pay-periods";
import type { PayCalendarDay } from "@/lib/utils/date";

/** A job as the request's cap pass reads it: its dates, pay schedule and bonus date. */
export type CapJob = JobRef &
  JobLike &
  Pick<
    JobForPaycheckInput,
    | "payPeriod"
    | "salaryDivisor"
    | "anchorPayDate"
    | "firstCheckEarlyYear"
    | "bonusMonth"
    | "bonusDayOfMonth"
  >;

/** A job's pay over a year: salary, its bonus, its other pay per check (`earnings`; absent: none
 *  counted, as the Projection's engine counts it as its own wages), `totalComp` with the cash
 *  other pay (Total compensation) and `limitPay` with the federal-taxable (payOnChecks). */
export type JobYearPay = CapJobPay & {
  bonusGross: number;
  totalComp: number;
  earnings?: readonly EarningLine[];
};

/** The cap pass's request: its household and every job's other-pay rows (paycheck_earnings). */
export type CapRequest = CapRequestHousehold & {
  earnings: Parameters<typeof jobEarningLines>[0];
};

/** `totalComp` and `limitPay` on `checks` of a job's checks, each a `periods`th of its salary. */
function payFields(
  pay: Pick<JobYearPay, "salary" | "bonusGross" | "earnings">,
  checks: number,
  periods: number,
  bonusPaid: boolean,
) {
  const terms = { ...pay, earnings: pay.earnings ?? [] };
  const on = payOnChecks(terms, checks, periods, bonusPaid);
  return { totalComp: on.gross, limitPay: on.limitPay };
}

/** A job's pay on a year of its checks (its pay schedule's periods), its bonus included; with no
 *  pay schedule, its salary and bonus (`totalComp`). */
export function yearRatePay(
  job: CapJob,
  pay: { salary: number; bonusGross: number; totalComp: number },
  earnings: readonly EarningLine[],
): JobYearPay {
  const base = { job, salary: pay.salary, bonusGross: pay.bonusGross };
  if (!job.payPeriod) return { ...base, earnings, totalComp: pay.totalComp };
  const periods = getPeriodsPerYear(job.payPeriod);
  const fields = payFields({ ...base, earnings }, periods, periods, true);
  return { ...base, earnings, ...fields };
}

/** A job's pay on every check it pays this tax year (`checks`), each salary ÷ its divisor, its
 *  bonus only on one of them, and whether it ended before `asOf`. */
export function payOnYearChecks(
  job: CapJob,
  pay: JobYearPay,
  asOf: PayCalendarDay,
): JobYearPay {
  if (!job.payPeriod) return pay;
  const input = {
    asOfDate: asOf,
    payPeriod: job.payPeriod,
    bonusMonth: job.bonusMonth ?? null,
    bonusDayOfMonth: job.bonusDayOfMonth ?? null,
    ...jobScheduleDates(job),
  };
  const { total } = jobChecksThisYear(input);
  const basis = jobCheckBasis(job, asOf);
  const check = bonusCheckNumber(input, pay.bonusGross);
  return {
    ...pay,
    bonusGross: check !== null ? pay.bonusGross : 0,
    checks: { ...basis, total },
    ...payFields(pay, total, basis.salaryDivisor, check !== null),
    ...(hasJobEnded(job, asOf) ? { ended: true as const } : {}),
  };
}

/** A cap pass job on a pay schedule. */
export type ScheduledJob = CapJob & {
  payPeriod: NonNullable<CapJob["payPeriod"]>;
};

/** A job's pay so far this tax year on the same checks (payOnYearChecks' `pay`), as Net Worth's
 *  pay so far counts it (`jobPayThrough`): its checks paid by `day` and its bonus once paid. */
export function paySoFarOnYearChecks(
  job: ScheduledJob,
  pay: JobYearPay,
  day: PayCalendarDay,
): number {
  const terms = { ...pay, earnings: pay.earnings ?? [] };
  return jobPayThrough(job, terms, day).gross;
}
