/**
 * The plan's one timeline: ages count from the primary person; withdrawals start
 * when the last person with a job stops work (else in the last person's retirement
 * year); the projection runs to the last person's end age.
 */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { addDays, ageInYear, calendarYear } from "@/lib/utils/date";

type TimelinePerson = {
  personId: number;
  birthYear: number;
  retirementAge: number;
  endAge: number;
};

type HouseholdTimeline = {
  /** The primary person's age in the plan's first year. */
  currentAge: number;
  /** The first year of withdrawals. */
  withdrawalsStartYear: number;
  /** The year the projection runs to. */
  projectionEndYear: number;
  /** Each earner's typed retirement year; empty with no earners. */
  retirementYearByPerson: Record<number, number>;
};

type RetiringPerson = Pick<
  TimelinePerson,
  "personId" | "birthYear" | "retirementAge"
>;

/** A job in the plan: whose, and its last day (YYYY-MM-DD; null: still running). */
type TimelineJob = { personId: number; endDate: string | null };

/** The year a person's typed retirement age falls in, whatever their jobs' last days say. */
export const typedRetirementYear = (
  person: Pick<TimelinePerson, "birthYear" | "retirementAge">,
): number => person.birthYear + person.retirementAge;

/** The year a person's work is over: their typed retirement year, or the year of the day after
 *  their last job's last day when that is later. */
export function stopsWorkingYear(
  person: RetiringPerson,
  jobs: readonly TimelineJob[],
): number {
  const afterJobs = jobs.flatMap((job) =>
    job.personId === person.personId && job.endDate !== null
      ? [calendarYear(addDays(job.endDate.slice(0, 10), 1))]
      : [],
  );
  return Math.max(typedRetirementYear(person), ...afterJobs);
}

/** The plan's jobs, each with the last day the plan gives it. A job with none ends as its person's
 *  typed retirement year starts when another job of theirs runs on past it: they leave the one and
 *  keep the other. */
export function withLastDays<J extends TimelineJob>(
  jobs: readonly J[],
  people: readonly RetiringPerson[],
): J[] {
  return jobs.map((job) => {
    const person = people.find((p) => p.personId === job.personId);
    if (job.endDate !== null || !person) return job;
    const typed = typedRetirementYear(person);
    return stopsWorkingYear(person, jobs) > typed
      ? { ...job, endDate: `${typed - 1}-12-31` }
      : job;
  });
}

/** The first year of withdrawals: the year the last earner stops work,
 *  or the last person's retirement year with no earners. */
export function planWithdrawalsStartYear(
  people: readonly RetiringPerson[],
  jobs: readonly TimelineJob[],
): number {
  const earners = people.filter((p) =>
    jobs.some((job) => job.personId === p.personId),
  );
  return Math.max(
    ...(earners.length > 0 ? earners : people).map((p) =>
      stopsWorkingYear(p, jobs),
    ),
  );
}

export function householdTimeline(input: {
  people: readonly TimelinePerson[];
  primaryPersonId: number;
  /** The plan's jobs, held now or later. */
  jobs: readonly TimelineJob[];
  /** The plan's first calendar year. */
  baseYear: number;
}): HouseholdTimeline {
  const { people, primaryPersonId, jobs, baseYear } = input;
  const primary =
    people.find((p) => p.personId === primaryPersonId) ?? people[0];
  if (!primary) throw new Error("householdTimeline needs at least one person");
  return {
    currentAge: ageInYear(primary.birthYear, baseYear),
    withdrawalsStartYear: planWithdrawalsStartYear(people, jobs),
    projectionEndYear: Math.max(...people.map((p) => p.birthYear + p.endAge)),
    retirementYearByPerson: Object.fromEntries(
      people
        .filter((p) => jobs.some((job) => job.personId === p.personId))
        .map((p) => [p.personId, typedRetirementYear(p)]),
    ),
  };
}

/** Year 0's months in the plan (UD-01): the months after the as-of day's, and its own month when
 *  the day is on or before the 15th (Jan 1 → 12, Jul 1 → 6, Mar 30 → 9). */
export function planMonthsLeft(asOf: Date) {
  return MONTHS_PER_YEAR - asOf.getMonth() - (asOf.getDate() > 15 ? 1 : 0);
}

/** Where a plan starts: its as-of year (year 0), and the share of that year still ahead, as the
 *  engine prorates year 0. */
export type PlanStart = {
  readonly year: number;
  readonly yearShareLeft: number;
};

export const planStartOf = (asOf: Date): PlanStart => ({
  year: asOf.getFullYear(),
  yearShareLeft: planMonthsLeft(asOf) / MONTHS_PER_YEAR,
});

/** The plan's first day and the ages it spans, which need no jobs. */
export type PlanAges = {
  asOfDate: Date;
  currentAge: number;
  projectionEndYear: number;
};

export type PlanYears = PlanAges & { withdrawalsStartYear: number };

/** A calendar year as the plan's age (the primary person's). */
export function planAgeInYear(plan: PlanAges, year: number): number {
  return plan.currentAge + (year - plan.asOfDate.getFullYear());
}

/** The plan's age when withdrawals start. Not anyone's retirement setting:
 *  in a couple it can be years past the primary person's own. */
export function planWithdrawalsStartAge(plan: PlanYears): number {
  return planAgeInYear(plan, plan.withdrawalsStartYear);
}

/** The plan's age in its last year. */
export function planEndAge(plan: PlanAges): number {
  return planAgeInYear(plan, plan.projectionEndYear);
}
