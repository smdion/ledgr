/** A job's pay as the cap pass reads it: on a year of its checks, or on its checks this tax year
 *  and so far (payOnChecks), with its other pay. */
import type { CapRequestHousehold } from "./cap-pass";
import type { JobRef } from "./contribution-rows";
import type { CapJobPay } from "./this-year-amounts";
import { type JobLike, hasJobEnded } from "@/lib/pure/household/profiles";
import {
  type JobForPaycheckInput,
  jobScheduleDates,
} from "@/lib/pure/paycheck/paycheck-input";
import {
  jobCheckShare,
  jobChecksThisYear,
} from "@/lib/pure/paycheck/job-last-check";
import { bonusCheckNumber } from "@/lib/pure/paycheck/bonus-check";
import { jobPayThrough, payOnChecks } from "@/lib/pure/paycheck/ended-job-pay";
import type { jobEarningLines } from "@/lib/pure/paycheck/paycheck-lines";
import type { EarningLine } from "@/lib/pure/paycheck/paycheck.types";
import { checkShare, salaryDivisor } from "@/lib/pure/paycheck/year-paydays";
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

/** A job's pay on every check it pays this tax year, each salary ÷ its divisor (an extra payday
 *  adds a check), its bonus only on one of them, and whether it ended before `asOf`. `share`: its
 *  contribution money's share of a year, on its pay schedule's periods. */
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
  const { share, total: regular } = jobCheckShare(job, job.payPeriod, asOf);
  const { total } = jobChecksThisYear(input);
  // A job whose only check is the extra payday has no regular check to show it apart from.
  const hasExtra = regular > 0 && regular < total;
  const divisor = salaryDivisor({
    ...input,
    ...(job.salaryDivisor ? { salaryDivisor: job.salaryDivisor } : {}),
  });
  const check = bonusCheckNumber(input, pay.bonusGross);
  return {
    ...pay,
    bonusGross: check !== null ? pay.bonusGross : 0,
    share,
    salaryShare: checkShare(total, divisor),
    ...(hasExtra && { regularPart: regular / total }),
    ...payFields(pay, total, divisor, check !== null),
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
