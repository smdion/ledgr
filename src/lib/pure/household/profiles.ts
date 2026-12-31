/**
 * Pure business logic for profile management, active job detection, and profile linking.
 * No DB or I/O dependency. Imports by path: the migrator bundles this file (through row-pay.ts).
 */

import {
  calendarYear,
  localMidnight,
  parseLocalDateOnly,
} from "../../utils/date";

// --- Profile deletion guards ---

type DeletionCheck = { allowed: boolean; reason?: string };

/**
 * Check if a budget profile can be deleted.
 */
export function canDeleteBudgetProfile(profile: {
  isActive: boolean;
}): DeletionCheck {
  if (profile.isActive)
    return { allowed: false, reason: "Cannot delete the active profile" };
  return { allowed: true };
}

/**
 * Whether a contribution profile can be deleted: at least one profile must remain
 * for the active setting to point at. The "used by a Plan" guard lives in the
 * router (assertNoPlanUses), which names the Plans.
 */
export function canDeleteContributionProfile(
  activeProfileId: number | null,
  profileId: number,
  profileCount: number,
): DeletionCheck {
  if (profileCount <= 1)
    return {
      allowed: false,
      reason: "Cannot delete the only remaining Contribution Profile",
    };
  if (activeProfileId === profileId)
    return {
      allowed: false,
      reason:
        "Cannot delete the active profile. Switch to a different profile first.",
    };
  return { allowed: true };
}

/**
 * Check if a salary profile can be deleted. Twin of
 * canDeleteContributionProfile — no sentinel id, same last-one-standing rule.
 */
export function canDeleteSalaryProfile(
  activeProfileId: number | null,
  profileId: number,
  profileCount: number,
): DeletionCheck {
  if (profileCount <= 1)
    return {
      allowed: false,
      reason: "Cannot delete the only remaining Salary Profile",
    };
  if (activeProfileId === profileId)
    return {
      allowed: false,
      reason:
        "Cannot delete the active profile. Switch to a different profile first.",
    };
  return { allowed: true };
}

/**
 * Whether a retirement profile can be deleted: the same last-one-standing rule
 * as canDeleteContributionProfile; "used by a Plan" lives in the router.
 */
export function canDeleteRetirementProfile(
  activeProfileId: number | null,
  profileId: number,
  profileCount: number,
): DeletionCheck {
  if (profileCount <= 1)
    return {
      allowed: false,
      reason: "Cannot delete the only remaining Retirement Profile",
    };
  if (activeProfileId === profileId)
    return {
      allowed: false,
      reason:
        "Cannot delete the active profile. Switch to a different profile first.",
    };
  return { allowed: true };
}

/**
 * Check if a column can be removed from a budget profile.
 */
export function canRemoveColumn(
  columnCount: number,
  colIndex: number,
): DeletionCheck {
  if (columnCount <= 1)
    return { allowed: false, reason: "Cannot remove the last column" };
  if (colIndex >= columnCount)
    return { allowed: false, reason: "Invalid column index" };
  return { allowed: true };
}

// --- Active job detection ---

/** Minimal job shape for active detection. */
export type JobLike = {
  personId: number;
  /** Date-only (YYYY-MM-DD), as stored. */
  startDate: string;
  endDate: string | null;
  /** A speculative job is a permanent, auto-provisioned peg for Salary
   *  Profiles to pin what-if scenarios against — it never ends (endDate is
   *  always null) but must NEVER be treated as a person's real, active job. */
  isSpeculative: boolean;
};

/** Whether a job's last day (its end date) is before `asOf`'s day. */
export function hasJobEnded(
  job: Pick<JobLike, "endDate">,
  asOf: Date,
): boolean {
  return (
    job.endDate !== null &&
    parseLocalDateOnly(job.endDate) < localMidnight(asOf)
  );
}

/**
 * A job is current from its start through its end date (both inclusive; no end =
 * still current), never when speculative. Callers pass the day they mean.
 */
function isJobCurrent(job: Omit<JobLike, "personId">, asOf: Date): boolean {
  // Date-only strings parse in local time, so a job that starts/ends on
  // `asOf` compares as the same calendar day (UTC parsing would put it
  // ~5–8h earlier in any US timezone).
  return (
    !job.isSpeculative &&
    parseLocalDateOnly(job.startDate) <= localMidnight(asOf) &&
    !hasJobEnded(job, asOf)
  );
}

/** Jobs in a person's order: started first, then the lower id, whatever order rows arrive in. */
export function startedFirst(
  a: { startDate: string; id: number },
  b: { startDate: string; id: number },
): number {
  if (a.startDate === b.startDate) return a.id - b.id;
  return a.startDate < b.startDate ? -1 : 1;
}

/** The person's current job on `asOf` (isJobCurrent). With two current,
 *  the one started first (then the lower id), whatever order rows arrive in. */
export function findActiveJob<T extends JobLike & { id: number }>(
  jobs: readonly T[],
  personId: number,
  asOf: Date,
): T | undefined {
  return jobs
    .filter((j) => j.personId === personId && isJobCurrent(j, asOf))
    .sort(startedFirst)[0];
}

/** A person's jobs held on any day of `year`, going by their dates; never a speculative one. */
export function jobsInYear<T extends JobLike>(
  jobs: readonly T[],
  personId: number,
  year: number,
): T[] {
  return jobs.filter(
    (job) =>
      job.personId === personId &&
      !job.isSpeculative &&
      calendarYear(job.startDate) <= year &&
      (job.endDate === null || calendarYear(job.endDate) >= year),
  );
}

/** Whether a person held a job on any day of `year` (`jobsInYear`). */
export const workedInYear = (
  jobs: readonly JobLike[],
  personId: number,
  year: number,
): boolean => jobsInYear(jobs, personId, year).length > 0;

/** Each person's one counted job on `asOf` (findActiveJob), the one started first leading. */
export function countedJobs<T extends JobLike & { id: number }>(
  jobs: readonly T[],
  asOf: Date,
): T[] {
  return filterActiveJobs(jobs, asOf).filter(
    (job) => findActiveJob(jobs, job.personId, asOf)?.id === job.id,
  );
}

/** A job's What-If tweak: the person's current job's only (findActiveJob, as Paycheck reads it);
 *  every other job keeps its Salary Profile pay. */
export function whatIfForJob<T extends JobLike & { id: number }, W>(
  job: T,
  jobs: readonly T[],
  asOf: Date,
  whatIf: ReadonlyMap<number, W>,
): W | undefined {
  return findActiveJob(jobs, job.personId, asOf)?.id === job.id
    ? whatIf.get(job.personId)
    : undefined;
}

/** Employers of a person's current jobs beside the one picked (findActiveJob):
 *  Paycheck shows only that one; empty when it is their only current job. */
export function otherCurrentJobs<T extends JobLike & { employerName: string }>(
  jobs: readonly T[],
  picked: T,
  asOf: Date,
): string[] {
  return jobs
    .filter(
      (j) =>
        j !== picked && j.personId === picked.personId && isJobCurrent(j, asOf),
    )
    .map((j) => j.employerName);
}

/** A person's job in a list of jobs (or of their pay): the first of theirs. Job lists come in
 *  findActiveJob's order (filterActiveJobs), so it is the job Paycheck shows for them. */
export function personJobIn<T>(
  items: readonly T[],
  personId: number | null,
  personOf: (item: T) => number,
): T | undefined {
  return items.find((x) => personOf(x) === personId);
}

/** Every current job on `asOf` (isJobCurrent), in findActiveJob's order (startedFirst): a
 *  person's first is the job Paycheck shows. */
export function filterActiveJobs<
  T extends Omit<JobLike, "personId"> & { id: number },
>(jobs: readonly T[], asOf: Date): T[] {
  return jobs.filter((j) => isJobCurrent(j, asOf)).sort(startedFirst);
}

/** The person's next job to start after `asOf`'s day (then the lower id), never a speculative one. */
export function nextJob<T extends JobLike & { id: number }>(
  jobs: readonly T[],
  personId: number,
  asOf: Date,
): T | undefined {
  return jobs
    .filter(
      (j) =>
        j.personId === personId &&
        !j.isSpeculative &&
        parseLocalDateOnly(j.startDate) > localMidnight(asOf),
    )
    .sort(startedFirst)[0];
}

/** The jobs a projection pays from `asOf` on: every one held then or later, never a speculative one.
 *  By person, each one's started first leading. */
export function plannedJobs<T extends JobLike & { id: number }>(
  jobs: readonly T[],
  asOf: Date,
): T[] {
  const people = [...new Set(jobs.map((j) => j.personId))];
  const planned = jobs
    .filter((j) => !j.isSpeculative && !hasJobEnded(j, asOf))
    .sort(startedFirst);
  return people.flatMap((id) => planned.filter((j) => j.personId === id));
}

/** Of the planned jobs, what each person's pay is today: the ones they hold on `asOf`, or — with
 *  none — the next one they start. */
export function todaysJobs<T extends JobLike & { id: number }>(
  planned: readonly T[],
  asOf: Date,
): T[] {
  const people = [...new Set(planned.map((j) => j.personId))];
  return people.flatMap((id) => {
    const own = planned.filter((j) => j.personId === id);
    const held = filterActiveJobs(own, asOf);
    return held.length > 0 ? held : own.slice(0, 1);
  });
}

/** The projection's note on when each person's jobs start and end, from their first start to their
 *  last end (null when every job runs throughout). */
export function jobYearsNote(
  jobs: readonly (Pick<JobLike, "startDate" | "endDate"> & {
    personId: number | null;
  })[],
  asOf: Date,
  nameOf: (personId: number) => string,
): string | null {
  const people = [...new Set(jobs.flatMap((j) => j.personId ?? []))];
  const parts = people.flatMap((id) => {
    const own = jobs.filter((j) => j.personId === id);
    const starts = own.map((j) => j.startDate).sort();
    const ends = own.flatMap((j) => j.endDate ?? []).sort();
    const start =
      parseLocalDateOnly(starts[0]!) > localMidnight(asOf)
        ? calendarYear(starts[0]!)
        : null;
    const end = ends.length === own.length ? calendarYear(ends.at(-1)!) : null;
    const whose = `${nameOf(id)}'s job`;
    if (start !== null && end !== null)
      return [`${whose} runs ${start}–${end}`];
    if (start !== null) return [`${whose} starts in ${start}`];
    return end !== null ? [`${whose} ends in ${end}`] : [];
  });
  return parts.length === 0
    ? null
    : `${parts.join("; ")} — each job pays only between its first and last day.`;
}

// --- Contribution account per-profile active-field resolution (concept 4) ---

/** A contribution account's raw entry under one Contribution Profile: absent =
 *  no value here (excluded); `isActive: false` = has a value but is switched
 *  off. */
export type ContributionAccountActiveFields = {
  contributionValue?: string | number;
  contributionMethod?: string;
  /** Also taken from bonus checks. */
  fromBonus?: boolean;
  isActive?: boolean;
} | null;

type ContributionFieldDisplayState = {
  /** True when the profile has a `contributionValue` for the account, "0"
   *  included (as getIncompleteContribAccountIds defines it). An entry can exist
   *  without one, e.g. only a `displayNameCustom`. */
  hasValue: boolean;
  /** True when the profile's entry explicitly turns the account off
   *  (`isActive: false`) rather than merely omitting it. */
  isDisabled: boolean;
  value: string | number | undefined;
  /** "%" for percent_of_salary, else "" — suffix for rendering `value`. */
  methodSuffix: string;
};

/**
 * A contribution account's display state from its per-profile entry, for the
 * Compare view and the Profile Manager summary. Edit forms bind the fields
 * directly instead.
 */
export function resolveContributionFieldDisplayState(
  activeFields: ContributionAccountActiveFields,
): ContributionFieldDisplayState {
  const hasValue = activeFields?.contributionValue !== undefined;
  const isDisabled = activeFields?.isActive === false;
  const methodSuffix =
    activeFields?.contributionMethod === "percent_of_salary" ? "%" : "";
  const value = activeFields?.contributionValue;

  return { hasValue, isDisabled, value, methodSuffix };
}

// --- Performance account deletion guard ---

/**
 * Check if a performance account can be deleted (no referencing performance records).
 */
export function canDeletePerformanceAccount(
  referenceCount: number,
  /** Entered holding periods (holding_periods FK is RESTRICT too). */
  holdingPeriodCount = 0,
): DeletionCheck {
  if (referenceCount > 0)
    return {
      allowed: false,
      reason: `Cannot delete: ${referenceCount} performance record(s) reference this account. Deactivate it instead.`,
    };
  if (holdingPeriodCount > 0)
    return {
      allowed: false,
      reason: `Cannot delete: ${holdingPeriodCount} holding period(s) entered for this account. Deactivate it instead.`,
    };
  return { allowed: true };
}
