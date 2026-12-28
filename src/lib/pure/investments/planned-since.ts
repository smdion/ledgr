/** The plan that came due between the day an account's money was last known and today. */

/** One contribution's part of an account's year at one day's setup, employer match included. */
export type YearPart = {
  /** The first day its job pays it (null: no job does). */
  startsOn: string | null;
  /** Of the year's plan, what is still to come after the day it was read, on that job's checks. */
  remaining: number;
  /** Of the year's plan, what its job pays from that day (no job: the whole year). */
  planned: number;
};

type Mix = { yearParts: readonly YearPart[] } | undefined;

/** The day whose setup says what was still to come: `day`, or Jan 1 when `day` is an earlier year's. */
export function setupDay(day: string, today: string): string {
  const newYear = `${today.slice(0, 4)}-01-01`;
  return day < newYear ? newYear : day;
}

/**
 * The plan after `day` through `today`: `then` is the setup on `setupDay`, `now` today's. A job
 * held then counts through its end, and one started since from its first day. One that starts later
 * adds nothing yet. With `day` in an earlier year, a check paid on Jan 1 counts too.
 */
export function plannedSince(
  then: Mix,
  now: Mix,
  day: string,
  today: string,
): number {
  const from = setupDay(day, today);
  const started = (p: YearPart, by: string) =>
    p.startsOn === null || p.startsOn <= by;
  let due = 0;
  for (const p of then?.yearParts ?? [])
    if (started(p, from)) due += day < from ? p.planned : p.remaining;
  for (const p of now?.yearParts ?? [])
    if (started(p, today))
      due += (started(p, from) ? 0 : p.planned) - p.remaining;
  return Math.max(0, due);
}
