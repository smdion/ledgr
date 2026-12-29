/** A plan year's contribution rows: every job held in the year, each one's rows at the part of the
 *  year it pays. */
import {
  type CappedRowFields,
  type CapPassRow,
  type CapRequestHousehold,
  capEffectiveContribs,
} from "./cap-pass";
import { splitYearShare, withLeftThisYear } from "./cap-request";
import { heldInYear } from "./job-in-year";
import type { CapJob, JobYearPay } from "./job-year-pay";
import { lastJobBefore } from "@/lib/pure/household/job-pay";
import type { SplitYear } from "@/lib/pure/household/work-months";
import { jobCheckShare } from "@/lib/pure/paycheck/job-last-check";
import { calendarYear, payCalendarDayOf } from "@/lib/utils/date";

type Row = CapPassRow & {
  targetAnnual?: string | number | null;
  yearShare?: number;
  /** Its money in the split year: its part there, capped with the year's other parts. */
  splitPart?: number;
  /** A job other than its person's last that ends in the retirement year stops there. */
  retirementBehavior?: "stops_at_owner_retirement";
};

/** The year's pay its rows' rates are shares of, in today's dollars: the household's, the part of it
 *  the people at work earn, and each person's (the engine's `todaysPayByYear`). */
export type RowPay = {
  total: number;
  held: number;
  byPerson: ReadonlyMap<number, number>;
};

/** `capYear` in the first year, then in each year through `lastYear` whose rows, money or pay
 *  differ. */
export function yearSteps<
  S extends { capped: readonly (Row & CappedRowFields)[]; pay: RowPay },
>(capYear: (year: number) => S, fromYear: number, lastYear: number) {
  const steps: (S & { year: number })[] = [];
  let previous: string | null = null;
  for (let year = fromYear; previous === null || year <= lastYear; year++) {
    const step = capYear(year);
    const { total, held, byPerson } = step.pay;
    const cut = JSON.stringify([
      [total, held, ...byPerson],
      ...step.capped.map((c) => [
        c.id,
        c.cappedValue,
        c.yearShare,
        c.splitPart,
        c.retirementBehavior,
      ]),
    ]);
    if (cut !== previous) steps.push({ ...step, year });
    previous = cut;
  }
  return steps;
}

/** The last year a profile's rows can differ: the year after retirement starts, or after a job's
 *  latest start or end, whose rows the retired years read by its own dates. */
export function lastJobStepYear(
  jobs: readonly Pick<CapJob, "startDate" | "endDate">[],
  retirementYear: number,
  planYear: number,
): number {
  const dates = jobs.flatMap((j) => [j.startDate, j.endDate ?? j.startDate]);
  return Math.max(retirementYear, planYear, ...dates.map(calendarYear)) + 1;
}

/** A row held for `part` of the year: its amount, match and own target at that part. A percent
 *  match is a rate on the contribution, so only its cap (a share of the year's pay) takes it. */
function atPart<R extends Row>(row: R, part: number): R {
  const of = (amount: string | number | null | undefined) =>
    amount == null ? null : Number(amount) * part;
  const isRate = row.employerMatchType === "percent_of_contribution";
  return {
    ...row,
    contributionValue: of(row.contributionValue),
    employerMatchValue: isRate
      ? row.employerMatchValue
      : of(row.employerMatchValue),
    employerMaxMatchPct: of(row.employerMaxMatchPct),
    targetAnnual: of(row.targetAnnual),
    yearShare: part,
  };
}

/** Each person's own job in the year first, the only one a row with no job runs on: their first with
 *  a part of the year in `shares`, else their first. The others with a part come after, for their
 *  own rows (`ownRowsOnly`). */
function yearJobs(
  jobs: readonly CapJob[],
  pays: readonly JobYearPay[],
  shares: ReadonlyMap<number, number>,
) {
  const inYear = (job: CapJob) => (shares.get(job.id) ?? 0) > 0;
  const people = [...new Set(jobs.map((j) => j.personId))];
  const own = people.flatMap((id) => {
    const theirs = jobs.filter((j) => j.personId === id);
    return theirs.find(inYear) ?? theirs[0] ?? [];
  });
  const others = jobs.filter((j) => inYear(j) && !own.includes(j));
  const payOf = (job: CapJob) => {
    const pay = pays.find((js) => js.job.id === job.id);
    if (!pay) throw new Error(`Job ${job.id} has no pay for its year's rows`);
    return pay;
  };
  return {
    activeJobs: [...own, ...others],
    jobSalaries: [
      ...own.map(payOf),
      ...others.map((job) => ({ ...payOf(job), ownRowsOnly: true as const })),
    ],
  };
}

/** `rows` on the jobs held in the tax year, capped on its money (`pays`). This year's and the split
 *  year's rows stay whole: their part-year entries hold the part. A person's last job's rows go on
 *  whole after retirement starts, and in a year a salary change alone pays them (`paidByHand`). */
export function capOnYearJobs<R extends Row>(
  rows: readonly R[],
  household: CapRequestHousehold & {
    retirementYear: number;
    split?: SplitYear;
    paidByHand: readonly number[];
    /** The jobs that ended this year before today: their money is already in. */
    ended?: Parameters<typeof withLeftThisYear>[4];
  },
  jobs: readonly CapJob[],
  pays: readonly JobYearPay[],
) {
  const { taxYear: year, asOf, retirementYear, split, ended } = household;
  const planYear = asOf.getFullYear();
  const yearEnd = payCalendarDayOf(`${year}-12-31`);
  // Retirement starts in its own year, or in the plan's when that is later.
  const retiredFrom = Math.max(retirementYear, planYear);
  const isLast = (job: CapJob) =>
    lastJobBefore(
      jobs.filter((j) => j.personId === job.personId),
      retiredFrom,
    ) === job;
  const last = new Set(jobs.filter(isLast));
  const shareOf = (job: CapJob) => {
    // Rows that go on with no job to pay them, past its last day too.
    const goesOn =
      last.has(job) &&
      (year >= retiredFrom || household.paidByHand.includes(job.personId));
    if (!heldInYear(job, year)) return goesOn ? 1 : 0;
    // A job with no pay schedule counts by months.
    const { share } = jobCheckShare(job, job.payPeriod ?? "monthly", yearEnd);
    if (year === planYear || year === split?.year) return share > 0 ? 1 : 0;
    return goesOn ? 1 : share;
  };
  // Only in the retirement year itself: a job ending in an already-retired plan's year goes on.
  const stops = (job: CapJob) =>
    year === retirementYear && !last.has(job) && !heldInYear(job, year + 1);
  const shares = new Map(jobs.map((j) => [j.id, shareOf(j)]));
  const stopped = new Set(jobs.filter(stops).map((j) => j.id));
  const held = rows.flatMap((row) => {
    const share = row.jobId === null ? 1 : shares.get(row.jobId);
    if (!share) return [];
    const part = share === 1 ? row : atPart(row, share);
    if (row.jobId === null || !stopped.has(row.jobId)) return [part];
    return [
      { ...part, retirementBehavior: "stops_at_owner_retirement" as const },
    ];
  });
  const onJobs = yearJobs(jobs, pays, shares);
  const { activeJobs, jobSalaries } = onJobs;
  const parts = capWithSplit(held, { ...household, ...onJobs }, split);
  return {
    capped:
      year === planYear
        ? withLeftThisYear(parts, household, activeJobs, jobSalaries, ended)
        : parts,
    ...onJobs,
  };
}

/** `rows` capped (capEffectiveContribs), in the split year with each row's `splitPart`: its part
 *  there (splitYearShare), capped with the other rows at theirs. A row by work months has none. */
export function capWithSplit<R extends Row>(
  rows: readonly R[],
  context: Parameters<typeof capEffectiveContribs>[1],
  split: SplitYear | undefined,
) {
  const capped = capEffectiveContribs(rows, context);
  if (context.taxYear !== split?.year) return capped;
  const shares = rows.map((row) => splitYearShare(row, split));
  const atParts = rows.map((row, k) => {
    const share = shares[k];
    return share === undefined ? row : atPart(row, share);
  });
  const partsCapped = capEffectiveContribs(atParts, context);
  return capped.map((row, k) => {
    const { cap } = partsCapped[k]!;
    if (shares[k] === undefined || !cap) return row;
    return { ...row, splitPart: cap.cappedAnnual };
  });
}
