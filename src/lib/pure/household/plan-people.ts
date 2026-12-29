/** Who the retirement plan is for: whose ages, dates and Social Security it runs on. */
import {
  filingRules,
  householdCouple,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import { isAdult } from "@/lib/pure/household/age";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { calendarYear } from "@/lib/utils/date";

export type PlanHousehold = {
  /** This year's filing status (`thisYearFilingStatus`); null: none set. */
  status: ReturnFilingStatus | null;
  /** The plan's jobs (`plannedJobs`). */
  jobs: readonly { personId: number }[];
  /** The plan's first year. */
  year: number;
};

/**
 * The primary person, their partner (`householdCouple`), and any other adult with a job in the
 * plan, whose pay it counts. A child takes no part, nor does a third adult without a job, such as
 * a parent: the plan doesn't wait for them to retire or run to their end age. On a status filed by
 * someone who keeps a home for a dependent, another adult without a job is that dependent.
 */
export function planPeople<
  P extends { id: number; dateOfBirth: string; isPrimaryUser: boolean },
>(people: readonly P[], { status, jobs, year }: PlanHousehold): P[] {
  const primary = getPrimaryPerson(people);
  const adults = people.filter(
    (p) => p === primary || isAdult(calendarYear(p.dateOfBirth), year),
  );
  const noPartner =
    status !== null && filingRules(status).keepsHomeForDependent;
  const couple = householdCouple(adults, (p) => ({
    birthYear: calendarYear(p.dateOfBirth),
    isPrimary: p === primary,
  }));
  return adults.filter(
    (p) =>
      p === primary ||
      (!noPartner && couple.includes(p)) ||
      jobs.some((job) => job.personId === p.id),
  );
}
