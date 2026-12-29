/** The pay of a person in a year, from their jobs' dates: a job pays in the months between its own
 *  dates. The one rule for the engine's pay and for the contribution rows sized on it. */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import {
  calendarDayOfMonth,
  calendarMonth,
  calendarYear,
  daysInMonth,
} from "@/lib/utils/date";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { planMonthsLeft } from "./household-timeline";

/** A job's first and last day (YYYY-MM-DD; no last day: still running). */
export type JobDates = { startDate: string; endDate: string | null };

/** A job in the plan: whose it is (null: the household's one salary, naming no one), its yearly pay
 *  and its federally taxable other pay in today's dollars, and its dates. */
export type PlanJob = JobDates & {
  personId: number | null;
  pay: number;
  otherWages: number;
};

/** A stretch of a calendar year, in months from its start (0 to 12): April to June is 3 to 6. */
export type YearMonths = { year: number; start: number; end: number };

export const wholeYear = (year: number): YearMonths => ({
  year,
  start: 0,
  end: MONTHS_PER_YEAR,
});

/** Where a day begins or ends, in months from the start of `year`: each day is its share of its
 *  own month, so June 10 ends at 5⅓. */
function monthsInto(year: number, date: string, edge: "begins" | "ends") {
  const y = calendarYear(date);
  const month = calendarMonth(date);
  const day = calendarDayOfMonth(date);
  const days = edge === "begins" ? day - 1 : day;
  return (
    (y - year) * MONTHS_PER_YEAR + month - 1 + days / daysInMonth(y, month)
  );
}

/** The part of `months` a job is held in, or null when it is held in none. */
function heldPart(
  { startDate, endDate }: JobDates,
  { year, start, end }: YearMonths,
): { start: number; end: number } | null {
  const held = {
    start: Math.max(start, monthsInto(year, startDate, "begins")),
    end: endDate ? Math.min(end, monthsInto(year, endDate, "ends")) : end,
  };
  return held.start < held.end ? held : null;
}

/** How many of `months` a job is held for, part months counted by their days. */
export function monthsHeld(job: JobDates, months: YearMonths): number {
  const held = heldPart(job, months);
  return held === null ? 0 : held.end - held.start;
}

/** How many of `months` any of the jobs is held for: days two jobs share count once. */
export function monthsAtWork(
  jobs: readonly JobDates[],
  months: YearMonths,
): number {
  return monthsCovered(jobs.map((job) => heldPart(job, months)));
}

/** How many months the held parts cover (null: a job held in none). */
function monthsCovered(
  held: readonly ({ start: number; end: number } | null)[],
): number {
  // A plain loop: every job's months are read in every projected year.
  const parts: { start: number; end: number }[] = [];
  for (const part of held) if (part) parts.push({ ...part });
  parts.sort((a, b) => a.start - b.start);
  const stretches: { start: number; end: number }[] = [];
  for (const part of parts) {
    const last = stretches.at(-1);
    if (last && part.start <= last.end) last.end = Math.max(last.end, part.end);
    else stretches.push(part);
  }
  return sumBy(stretches, ({ start, end }) => end - start);
}

/** Where in `months` the last of the jobs held in them ends (their start: none is). */
export const workEnds = (
  jobs: readonly JobDates[],
  months: YearMonths,
): number =>
  Math.max(
    months.start,
    ...jobs.flatMap((job) => heldPart(job, months)?.end ?? []),
  );

/** The plan's dates a year's pay reads. `workMonths`: the person's months worked in the
 *  retirement year, when their work ends in it. */
export type PayYear = {
  year: number;
  asOf: Date;
  retirementYear: number;
  workMonths: number | undefined;
};

/** A plan year's months: year 0's are the ones left. */
export function planMonths(year: number, asOf: Date): YearMonths {
  const start =
    year === asOf.getFullYear() ? MONTHS_PER_YEAR - planMonthsLeft(asOf) : 0;
  return { ...wholeYear(year), start };
}

/** A person's jobs in a plan year: each job's share of its yearly pay (`shares`, in job order) and
 *  the share of the year with any job (`worked`), over the year's months in the plan. They are
 *  shares of a yearly rate: year 0's of its months left, and a retirement year's of the months
 *  worked in it, which the engine then multiplies by. */
export function jobShares(
  jobs: readonly JobDates[],
  { year, asOf, retirementYear, workMonths }: PayYear,
): { shares: number[]; worked: number } {
  const { start } = planMonths(year, asOf);
  const retiring = year === retirementYear ? workMonths : undefined;
  const left = retiring ?? MONTHS_PER_YEAR - start;
  if (left > 0) return sharesOf(jobs, { year, start, end: start + left }, left);
  // No month left to count (from December 16, or work that ends as the plan starts): the yearly
  // rate of the person's jobs that month, else for work that ends then their last job's.
  const month = Math.min(start, MONTHS_PER_YEAR - 1);
  const then = { year, start: month, end: month + 1 };
  const held = monthsAtWork(jobs, then);
  if (held > 0) return sharesOf(jobs, then, held);
  const last = retiring === undefined ? undefined : lastJob(jobs);
  return {
    shares: jobs.map((job) => (job === last ? 1 : 0)),
    worked: last ? 1 : 0,
  };
}

/** Each job's months held in `months`, and the months with any job, as shares of `length`: both
 *  from one reading of each job's dates. */
function sharesOf(
  jobs: readonly JobDates[],
  months: YearMonths,
  length: number,
) {
  const held = jobs.map((job) => heldPart(job, months));
  return {
    shares: held.map((part) => (part ? (part.end - part.start) / length : 0)),
    worked: monthsCovered(held) / length,
  };
}

/** A year's sum over a person's jobs of a yearly figure (`of`, by the job's place), each for its
 *  share of the year (`jobShares`). */
export const sumOfShares = (
  shares: readonly number[],
  of: (place: number) => number,
): number => shares.reduce((sum, share, place) => sum + of(place) * share, 0);

/** The yearly rate a person's jobs pay, from the first year in `years` that one of the `changed`
 *  ones (by place) is held: again in each year it differs. A year with no job held has none. */
export function payRateSteps(
  jobs: readonly PlanJob[],
  changed: readonly boolean[],
  plan: Omit<PayYear, "year">,
  years: { from: number; through: number },
): { year: number; pay: number }[] {
  const steps: { year: number; pay: number }[] = [];
  for (let year = years.from; year <= years.through; year++) {
    const { shares, worked } = jobShares(jobs, { ...plan, year });
    const reached = shares.some((share, i) => share > 0 && changed[i]);
    if (worked === 0 || (steps.length === 0 && !reached)) continue;
    const pay = sumOfShares(shares, (i) => jobs[i]!.pay) / worked;
    if (pay !== steps.at(-1)?.pay) steps.push({ year, pay });
  }
  return steps;
}

/** The salary that gives one paycheck the pay of all a person's jobs: the first job's `salary`,
 *  scaled from its own pay to all of theirs. */
export const salaryOfAllJobs = (
  salary: number,
  { first, all }: { first: number; all: number },
): number => salary * safeDivide(all, first, 1);

/** The job a person holds last: the latest to end, a running one after every other, and the first
 *  listed of two that end together. */
export function lastJob<J extends JobDates>(jobs: readonly J[]): J | undefined {
  const endOf = (job: J) => job.endDate ?? "9999-12-31";
  return [...jobs].sort((a, b) => endOf(b).localeCompare(endOf(a)))[0];
}

/** The job a person retires from: their last one (`lastJob`) that starts by `retirementYear`. One
 *  that starts later isn't worked in the plan. */
export const lastJobBefore = <J extends JobDates>(
  jobs: readonly J[],
  retirementYear: number,
): J | undefined =>
  lastJob(jobs.filter((job) => calendarYear(job.startDate) <= retirementYear));

/** Whether a salary change stands for a job nobody entered: the latest one from the plan's first
 *  year to `year`, set in a year the person isn't at work, is above $0. */
export function paidWithoutJob(
  { year, planYear }: { year: number; planYear: number },
  atWork: (year: number) => boolean,
  salaryIn: (year: number) => number | undefined,
): boolean {
  // The change first: with none above $0, no year's job dates are read.
  let changed = year;
  while (changed >= planYear && salaryIn(changed) === undefined) changed--;
  if (changed < planYear || salaryIn(changed)! <= 0) return false;
  for (let y = year; y >= changed; y--) if (atWork(y)) return false;
  return true;
}
