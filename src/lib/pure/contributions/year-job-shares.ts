/** A year's contribution rows after a "Changes by year" switch: every job held in the year, each
 *  one's rows at the part of the year it pays. */
import {
  type CappedRowFields,
  type CapPassRow,
  type CapRequestHousehold,
  capEffectiveContribs,
} from "./cap-pass";
import { heldInYear, splitYearShare, withLeftThisYear } from "./cap-request";
import type { CapJob, JobYearPay } from "./job-year-pay";
import { hasJobEnded } from "@/lib/pure/household/profiles";
import type { SplitYear } from "@/lib/pure/household/work-months";
import { jobCheckShare } from "@/lib/pure/paycheck/job-last-check";
import { calendarYear, payCalendarDayOf } from "@/lib/utils/date";

type Row = CapPassRow & {
  targetAnnual?: string | number | null;
  yearShare?: number;
  /** Its money in the split year: its part there, capped with the year's other parts. */
  splitPart?: number;
  /** A job the plan doesn't follow that ends in the retirement year stops there. */
  retirementBehavior?: "stops_at_owner_retirement";
};

/** `capYear` in the first year, then in each year through `lastYear` whose rows or money differ. */
export function yearSteps<
  S extends { capped: readonly (Row & CappedRowFields)[] },
>(capYear: (year: number) => S, fromYear: number, lastYear: number) {
  const steps: (S & { year: number })[] = [];
  let previous: string | null = null;
  for (let year = fromYear; previous === null || year <= lastYear; year++) {
    const step = capYear(year);
    const cut = JSON.stringify(
      step.capped.map((c) => [
        c.id,
        c.cappedValue,
        c.yearShare,
        c.splitPart,
        c.retirementBehavior,
      ]),
    );
    if (cut !== previous) steps.push({ ...step, year });
    previous = cut;
  }
  return steps;
}

/** The last year a switch's rows can differ: the year after retirement starts, or after a job's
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

/** `rows` on the jobs held in the tax year (others' `pays` are `ownRowsOnly`), capped on its money.
 *  This year's and the split year's rows stay whole: their part-year entries hold the part. After
 *  retirement starts, the followed jobs' rows are whole and the others' go by their own dates. */
export function capOnYearJobs<R extends Row>(
  rows: readonly R[],
  household: CapRequestHousehold & {
    retirementYear: number;
    split?: SplitYear;
  },
  jobs: readonly CapJob[],
  pays: readonly JobYearPay[],
) {
  const { taxYear: year, asOf, retirementYear, split } = household;
  const planYear = asOf.getFullYear();
  const yearEnd = payCalendarDayOf(`${year}-12-31`);
  // Retirement starts in its own year, or in the plan's when that is later.
  const retiredFrom = Math.max(retirementYear, planYear);
  const followed = new Set(
    pays.flatMap((js) => (js.ownRowsOnly ? [] : [js.job.id])),
  );
  const shareOf = (job: CapJob) => {
    if (hasJobEnded(job, asOf)) return 0;
    // The followed job's rows that go on in retirement, past its last day too.
    const goesOn = year >= retiredFrom && followed.has(job.id);
    if (!heldInYear(job, year)) return goesOn ? 1 : 0;
    // A job with no pay schedule counts by months.
    const { share } = jobCheckShare(job, job.payPeriod ?? "monthly", yearEnd);
    if (year === planYear || year === split?.year) return share > 0 ? 1 : 0;
    return goesOn ? 1 : share;
  };
  // Only in the retirement year itself: a job ending in an already-retired plan's year goes on.
  const stops = (job: CapJob) =>
    year === retirementYear &&
    !followed.has(job.id) &&
    !heldInYear(job, year + 1);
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
  const jobSalaries = pays.filter(
    (js) => !js.ownRowsOnly || shares.get(js.job.id),
  );
  const paid = new Set(jobSalaries.map((js) => js.job.id));
  const activeJobs = jobs.filter((j) => paid.has(j.id));
  const onJobs = { activeJobs, jobSalaries };
  const context = { ...household, ...onJobs };
  const parts = capWithSplit(held, context, split);
  return {
    capped:
      year === planYear
        ? withLeftThisYear(parts, household, activeJobs, jobSalaries)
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
