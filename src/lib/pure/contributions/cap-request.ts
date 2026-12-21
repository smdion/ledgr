/** The IRS-limit cap pass for a request: the household's jobs and this year's pay. */
import {
  type CappedRowFields,
  type CapPassRow,
  type CapRequestHousehold,
  capEffectiveContribs,
  capPassWithYearMoney,
} from "./cap-pass";
import type { JobRef } from "./contribution-rows";
import type { CapJobPay, CapPassPerson } from "./this-year-amounts";
import { WHOLE_YEAR } from "./already-in";
import {
  type AccountCategory,
  categoriesWithIrsLimit,
  getAccountTypeConfig,
} from "@/lib/config/account-types";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { safeDivide } from "@/lib/utils/math";
import {
  type JobLike,
  filterActiveJobs,
  hasJobEnded,
  whatIfForJob,
} from "@/lib/pure/household/profiles";
import {
  type SalaryProfileActiveMap,
  type SalaryActiveMap,
  NO_YEAR_PAY,
  thisYearJobPay,
} from "@/lib/pure/household/compensation";
import {
  type JobForPaycheckInput,
  jobScheduleDates,
} from "@/lib/pure/paycheck/paycheck-input";
import {
  jobCheckShare,
  jobChecksLeft,
} from "@/lib/pure/paycheck/job-last-check";
import { bonusCheckNumber } from "@/lib/pure/paycheck/bonus-check";
import {
  type PayCalendarDay,
  payCalendarDay,
  payCalendarDayOf,
} from "@/lib/utils/date";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { rowPaySchedule } from "./row-pay";
import { fractionFromPercent } from "./contribution-amount";
import { toNumber } from "@/lib/utils/numbers";
import type { SplitYear } from "@/lib/pure/household/work-months";

/** A job as the request's cap pass reads it: its dates, pay schedule and bonus date. */
export type CapJob = JobRef &
  JobLike &
  Pick<
    JobForPaycheckInput,
    "payPeriod" | "anchorPayDate" | "bonusMonth" | "bonusDayOfMonth"
  >;

/** A job's pay over a year: salary, its bonus and the two together. */
export type JobYearPay = CapJobPay & { bonusGross: number; totalComp: number };

const dayOf = (date: string | Date) =>
  typeof date === "string" ? date.slice(0, 10) : calendarDateOf(date);

/** Whether a job is held on any day of `year` (a what-if job never is). */
export function heldInYear(job: JobLike, year: number): boolean {
  return (
    !job.isSpeculative &&
    dayOf(job.startDate) <= `${year}-12-31` &&
    (!job.endDate || dayOf(job.endDate) >= `${year}-01-01`)
  );
}

/**
 * The months a person's HSA rows cover in the tax year (IRC 223(b)(2)), as a mask: every month
 * when one has no job or its job is held on Dec 1 (the last-month rule, 223(b)(8)), else the
 * months whose 1st falls inside an HSA row's job.
 */
function coveredMonths(
  rows: readonly CapPassRow[],
  jobs: readonly CapJob[],
  personId: number,
  taxYear: number,
): number {
  let mask = 0;
  let hasHsa = false;
  for (const r of rows) {
    const type = categoriesWithIrsLimit().find((c) => c === r.accountType);
    if (r.personId !== personId || !type) continue;
    if (!getAccountTypeConfig(type).irsLimitKeys?.coverageVariant) continue;
    hasHsa = true;
    const job = jobs.find((j) => j.id === r.jobId);
    if (r.jobId === null) return WHOLE_YEAR;
    if (!job) continue;
    for (let m = 0; m < 12; m++) {
      const first = `${taxYear}-${String(m + 1).padStart(2, "0")}-01`;
      if (
        dayOf(job.startDate) <= first &&
        (!job.endDate || dayOf(job.endDate) >= first)
      )
        mask |= 1 << m;
    }
  }
  return !hasHsa || mask & (1 << 11) ? WHOLE_YEAR : mask;
}

/** The pass's this-year input (415(c), 219: this year's pay, Reg. 1.415(c)-2(e)): every job held in
 *  the tax year, current ones first, with the share of a year's checks it pays, its bonus only on
 *  one of its checks and whether it ended before `asOf`; and each person's HSA months. */
function thisYearInput(
  rows: readonly CapPassRow[],
  household: CapRequestHousehold,
  jobs: readonly CapJob[],
  asOf: PayCalendarDay,
  activeJobs: readonly CapJob[],
  payOf: (job: CapJob) => JobYearPay,
) {
  const { taxYear } = household;
  const held = jobs.filter(
    (j) =>
      heldInYear(j, taxYear) &&
      household.people.some((p) => p.id === j.personId),
  );
  const ordered = [
    ...activeJobs,
    ...held.filter((j) => !activeJobs.includes(j)),
  ];
  const jobSalaries = ordered.map((job): JobYearPay => {
    const pay: JobYearPay = activeJobs.includes(job)
      ? payOf(job)
      : { ...payOf(job), ownRowsOnly: true };
    if (!job.payPeriod) return pay;
    const input = {
      asOfDate: asOf,
      payPeriod: job.payPeriod,
      bonusMonth: job.bonusMonth ?? null,
      bonusDayOfMonth: job.bonusDayOfMonth ?? null,
      ...jobScheduleDates(job),
    };
    const { share } = jobCheckShare(job, job.payPeriod, asOf);
    const check = bonusCheckNumber(input, pay.bonusGross);
    const bonusGross = check !== null ? pay.bonusGross : 0;
    return {
      ...pay,
      bonusGross,
      share,
      totalComp:
        pay.totalComp -
        pay.salary * (1 - share) -
        (pay.bonusGross - bonusGross),
      ...(hasJobEnded(job, asOf) ? { ended: true as const } : {}),
    };
  });
  const people = household.people.map((p): CapPassPerson => {
    const months = coveredMonths(rows, ordered, p.id, taxYear);
    return months === WHOLE_YEAR ? p : { ...p, coveredMonths: months };
  });
  return { activeJobs: ordered, jobSalaries, people };
}

/** The request's jobs held on its date in its tax year (else on Dec 31) and each job's pay. */
function requestJobs(
  household: CapRequestHousehold,
  jobs: readonly CapJob[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  salaryActiveMap: SalaryActiveMap,
) {
  const asOf =
    household.taxYear === household.asOf.getFullYear()
      ? household.asOf
      : new Date(household.taxYear, 11, 31);
  const activeJobs = filterActiveJobs(jobs, asOf).filter((j) =>
    household.people.some((p) => p.id === j.personId),
  );
  const payOf = (job: CapJob): JobYearPay => {
    const whatIf = whatIfForJob(job, jobs, asOf, salaryActiveMap);
    const { salary, bonusGross, totalComp } =
      thisYearJobPay(job, salaryProfileActiveMap, whatIf, household.taxYear) ??
      NO_YEAR_PAY;
    return { job, salary, bonusGross, totalComp };
  };
  return { asOf, activeJobs, payOf };
}

/** Cap a request's effective rows on a year's pay at the jobs held on its date (the rate a year of
 *  checks pays): every job each person holds counts (IRC 219(f)(1)); a What-If salary is the current job's only. */
export function capAtYearRate<R extends CapPassRow>(
  rows: readonly R[],
  household: CapRequestHousehold,
  jobs: readonly CapJob[],
  salaryProfileActiveMap: SalaryProfileActiveMap,
  salaryActiveMap: SalaryActiveMap,
): (R & CappedRowFields)[] {
  const { activeJobs, payOf } = requestJobs(
    household,
    jobs,
    salaryProfileActiveMap,
    salaryActiveMap,
  );
  return capEffectiveContribs(rows, {
    ...household,
    activeJobs,
    jobSalaries: activeJobs.map(payOf),
  });
}

/** Cap a request's effective rows on this tax year's checks at every job held in it (thisYearInput):
 *  what every figure of the request reads. */
export function capForRequest<R extends CapPassRow>(
  ...request: Parameters<typeof capAtYearRate<R>>
): (R & CappedRowFields)[] {
  return capForRequestWithYearMoney(...request).rows;
}

/** capForRequest, with each row's money this tax year after the cut (rowYearMoney, when asked)
 *  each job's pay on its checks this year (`share`; `totalComp` less a bonus it doesn't pay), and
 *  the people with the months their HSA covers. */
export function capForRequestWithYearMoney<R extends CapPassRow>(
  ...request: Parameters<typeof capAtYearRate<R>>
) {
  const [rows, household, jobs, salaryProfiles, whatIf] = request;
  const { asOf, activeJobs, payOf } = requestJobs(
    household,
    jobs,
    salaryProfiles,
    whatIf,
  );
  // This tax year's checks count on the pay calendar's day, as withLeftThisYear's do.
  const day = payCalendarDay(asOf);
  const input = thisYearInput(rows, household, jobs, day, activeJobs, payOf);
  const pass = capPassWithYearMoney(rows, { ...household, ...input });
  return { ...pass, jobPay: input.jobSalaries, people: input.people };
}

const overOf = (cap: CappedRowFields["cap"]) => (cap ? cap.overBy : 0);

/** The rows for a save check: each as the pass that leaves it further over (a year's pay, or this
 *  tax year's checks), so a save over in either is refused. */
export function capForSaveCheck<R extends CapPassRow>(
  ...request: Parameters<typeof capAtYearRate<R>>
) {
  const thisYear = capForRequest(...request);
  // Both passes keep the rows' order, so row k is the same row in each.
  return capAtYearRate(...request).map((c, k) =>
    overOf(thisYear[k]!.cap) > overOf(c.cap) ? thisYear[k]! : c,
  );
}

/** The job whose checks a row's part year counts (rowPaySchedule's), or none, by months: a row with
 *  no job of its own is a yearly amount once its person's job ends in `year`. */
export function partYearJob<J extends JobRef & JobLike>(
  row: Parameters<typeof rowPaySchedule>[0],
  jobs: readonly J[],
  year: number,
): J | undefined {
  const { job } = rowPaySchedule(row, jobs);
  const ends = job?.endDate != null && dayOf(job.endDate) <= `${year}-12-31`;
  return row.jobId === null && ends ? undefined : job;
}

/** Whether a row's amount is per check: a set amount, or a percent of pay (an absent method's). */
const isPaidByCheck = ({ contributionMethod }: CapPassRow) =>
  contributionMethod === null ||
  contributionMethod === "percent_of_salary" ||
  contributionMethod === "fixed_per_period";

/** The jobs that ended this year before the date, with their pay, and their rows. */
type EndedThisYear = {
  pay: readonly (JobYearPay & { job: CapJob })[];
  rows: readonly CapPassRow[];
};

/** Engine year 0's `partYear` entry by each row's job's checks (partYearJob): share left and paid,
 *  jobChecksLeft; a limited row's money left after the `ended` jobs' money already in, capped less
 *  configured × checks paid (the late-year rule). No schedule (a joint row): by months. */
export function withLeftThisYear<R extends CapPassRow & CappedRowFields>(
  rows: readonly R[],
  household: CapRequestHousehold,
  jobs: readonly CapJob[],
  jobSalaries: readonly JobYearPay[],
  ended: EndedThisYear = { pay: [], rows: [] },
): (R & { partYear?: ContributionSpec["partYear"] })[] {
  const allPay = [...jobSalaries, ...ended.pay];
  const payOf = (job: CapJob) => {
    const pay = allPay.find((js) => js.job.id === job.id);
    if (!pay)
      throw new Error(`Job ${job.id} has no pay in the cap pass's input`);
    return pay;
  };
  // The plan's as-of day on the pay calendar: a check that day is paid.
  const asOf = payCalendarDay(household.asOf);
  const year = asOf.getFullYear();
  // Every row of `rows` comes first, so row k's verdict is thisYear[k].
  const counted = [...rows, ...ended.rows];
  const heldJobs = [...jobs, ...ended.pay.map((js) => js.job)];
  const input = thisYearInput(counted, household, heldJobs, asOf, jobs, payOf);
  // A row with no job of its own, paid by the check, runs on the checks its person's job pays.
  const ownRowShares = new Map<number, number>();
  for (const r of rows) {
    const job = r.jobId === null ? partYearJob(r, jobs, year) : undefined;
    if (!job?.payPeriod || !isPaidByCheck(r)) continue;
    const held = heldInYear(job, year);
    const { share } = jobCheckShare(job, job.payPeriod, asOf);
    ownRowShares.set(r.id, held ? share : 0);
  }
  const context = { ...household, ...input, ownRowShares };
  const thisYear = capEffectiveContribs(counted, context);
  return rows.map((r, k) => {
    const job = partYearJob(r, jobs, year);
    if (!job?.payPeriod) return r;
    const checks = jobChecksLeft(job, job.payPeriod, asOf);
    const { total, paid, left: share, periods } = checks;
    const shares = { share, paid: safeDivide(paid, periods, 0) };
    const cap = thisYear[k]!.cap;
    if (!cap) return { ...r, partYear: { [year]: shares } };
    const left = Math.max(
      0,
      cap.cappedAnnual - cap.annual * safeDivide(paid, total, 0),
    );
    // Over its limit: this year's configured money on the checks left, less what they hold.
    const over = Math.max(
      0,
      cap.annual * safeDivide(total - paid, total, 0) - left,
    );
    return { ...r, partYear: { [year]: { ...shares, left, over } } };
  });
}

/** A row's split-year share: its job's checks to its earner's last day, or to its own end when
 *  `ownEnds` and earlier (none: 0). Undefined with no job's schedule: it runs on work months. */
export function splitYearShare(
  row: Parameters<typeof rowPaySchedule>[0],
  split: SplitYear,
): number | undefined {
  const job = partYearJob(row, split.jobs, split.year);
  if (!job?.payPeriod) return undefined;
  const workedTo = split.lastDays[job.personId];
  const ownEnd = split.ownEnds && job.endDate ? dayOf(job.endDate) : undefined;
  const lastDay = workedTo && ownEnd && ownEnd < workedTo ? ownEnd : workedTo;
  if (!lastDay) return 0;
  const yearEnd = payCalendarDayOf(`${split.year}-12-31`);
  return jobCheckShare(job, job.payPeriod, yearEnd, lastDay).share;
}

/** A row with the split year's `partYear` entry (splitYearShare); a limited row's money there is
 *  its `splitPart` (capWithSplit), in `baseAnnual`'s money, from the split year's own step. */
export function withWorkMonths<
  R extends Parameters<typeof rowPaySchedule>[0] & {
    partYear?: ContributionSpec["partYear"];
    splitPart?: number;
  },
>(
  row: R,
  split: SplitYear | undefined,
): R & { partYear?: ContributionSpec["partYear"] } {
  const share = split && splitYearShare(row, split);
  if (!split || share === undefined) return row;
  const { splitPart: left } = row;
  const entry = left === undefined ? { share } : { share, left };
  return { ...row, partYear: { ...row.partYear, [split.year]: entry } };
}

/** An Auto Maximize row's part of its person's yearly room: all of it, as all their jobs share the
 *  yearly 401(k) and IRA limits (IRC 402(g), 219); a limit by months (HSA, 223(b)(2)): `yearShare`. */
export const maximizePart = (row: {
  accountType: AccountCategory;
  yearShare?: number;
}) =>
  getAccountTypeConfig(row.accountType).irsLimitKeys?.coverageVariant
    ? (row.yearShare ?? 1)
    : 1;

/** A spec's part-year fields: its job's checks left (withLeftThisYear), which year 0 reads, and a
 *  split retirement year's checks (withWorkMonths). With none, its part years run by months. */
export const partYearFields = (
  row: Parameters<typeof withWorkMonths>[0],
  split: SplitYear | undefined,
) => {
  const c = withWorkMonths(row, split);
  return c.partYear ? { partYear: c.partYear } : {};
};

/** An over-limit row's value and yearly money as configured (the cap pass cut it): the engine
 *  caps the configured money each year and overflows the rest. */
export function configuredFields(
  row: Pick<CappedRowFields, "cap"> & {
    contributionValue: string | number | null;
  },
  method: ContributionSpec["method"],
): Pick<ContributionSpec, "configured"> {
  if (!row.cap || row.cap.overBy <= 0) return {};
  const value = toNumber(String(row.contributionValue ?? "0"));
  return {
    configured: {
      value:
        method === "percent_of_salary" ? fractionFromPercent(value) : value,
      baseAnnual: row.cap.annual,
    },
  };
}
