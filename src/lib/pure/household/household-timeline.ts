/**
 * The plan's one timeline: ages count from the primary person; withdrawals start
 * when the last person with a job retires (else the last person's retirement
 * year); the projection runs to the last person's end age.
 */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { ageInYear } from "@/lib/utils/date";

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
  retirementYear: number;
  /** The year the projection runs to. */
  projectionEndYear: number;
  /** Each earner's own retirement year; empty with no earners. */
  retirementYearByPerson: Record<number, number>;
};

/** The first year of withdrawals: the last earner's own retirement year,
 *  or the last person's with no earners. */
export function planWithdrawalsStartYear(
  people: readonly {
    personId: number;
    birthYear: number;
    retirementAge: number;
  }[],
  earnerIds: readonly number[],
): number {
  const earners = people.filter((p) => earnerIds.includes(p.personId));
  return Math.max(
    ...(earners.length > 0 ? earners : people).map(
      (p) => p.birthYear + p.retirementAge,
    ),
  );
}

export function householdTimeline(input: {
  people: readonly TimelinePerson[];
  primaryPersonId: number;
  /** People with a job in the plan. */
  earnerIds: readonly number[];
  /** The plan's first calendar year. */
  baseYear: number;
}): HouseholdTimeline {
  const { people, primaryPersonId, earnerIds, baseYear } = input;
  const primary =
    people.find((p) => p.personId === primaryPersonId) ?? people[0];
  if (!primary) throw new Error("householdTimeline needs at least one person");
  return {
    currentAge: ageInYear(primary.birthYear, baseYear),
    retirementYear: planWithdrawalsStartYear(people, earnerIds),
    projectionEndYear: Math.max(...people.map((p) => p.birthYear + p.endAge)),
    retirementYearByPerson: Object.fromEntries(
      people
        .filter((p) => earnerIds.includes(p.personId))
        .map((p) => [p.personId, p.birthYear + p.retirementAge]),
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

export type PlanYears = PlanAges & { retirementYear: number };

/** A calendar year as the plan's age (the primary person's). */
export function planAgeInYear(plan: PlanAges, year: number): number {
  return plan.currentAge + (year - plan.asOfDate.getFullYear());
}

/** The plan's age when withdrawals start. Not anyone's retirement setting:
 *  in a couple it can be years past the primary person's own. */
export function planWithdrawalsStartAge(plan: PlanYears): number {
  return planAgeInYear(plan, plan.retirementYear);
}

/** The plan's age in its last year. */
export function planEndAge(plan: PlanAges): number {
  return planAgeInYear(plan, plan.projectionEndYear);
}
