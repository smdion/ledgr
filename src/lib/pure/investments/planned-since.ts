/** The plan that came due between two days: the one estimate of money Ledgr hasn't seen recorded. */
import type { StoredAccountType } from "@/lib/config/account-types.types";
import type { AccountMoney } from "@/lib/pure/contributions/account-money-shares";
import { roundToCents } from "@/lib/utils/math";

/** One contribution's part of the year at one day's setup. */
export type YearPart = {
  contribId: number;
  /** The tracked account it pays into; null when it is linked to none. */
  performanceAccountId: number | null;
  accountType: StoredAccountType;
  /** Whose money it is; null for the household's. */
  personId: number | null;
  /** Its method is once a year, which no day says is due (contribRemainingFraction). */
  onceAYear: boolean;
  /** Its plan has an employer match (an ESPP's discount isn't one) in a year its job is held. */
  hasMatch: boolean;
  /** The first day its job pays it (null: no job does). */
  startsOn: string | null;
  /** The year's plan, employer match apart. */
  yearly: AccountMoney;
  /** The shares of `yearly` still to come after the day it was read, on that job's checks. */
  remaining: AccountMoney;
  /** The shares its job pays from its first day (no job: the whole year). */
  planned: AccountMoney;
};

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
  then: readonly YearPart[],
  now: readonly YearPart[],
  day: string,
  today: string,
): AccountMoney {
  const from = setupDay(day, today);
  const started = (p: YearPart, by: string) =>
    p.startsOn === null || p.startsOn <= by;
  const due = { contributions: 0, employerMatch: 0 };
  const add = (p: YearPart, share: AccountMoney, sign = 1) => {
    due.contributions += sign * p.yearly.contributions * share.contributions;
    due.employerMatch += sign * p.yearly.employerMatch * share.employerMatch;
  };
  if (day < today) {
    for (const p of then)
      if (started(p, from)) add(p, day < from ? p.planned : p.remaining);
    for (const p of now) {
      if (!started(p, today)) continue;
      if (!started(p, from)) add(p, p.planned);
      add(p, p.remaining, -1);
    }
  }
  return {
    contributions: roundToCents(Math.max(0, due.contributions)),
    employerMatch: roundToCents(Math.max(0, due.employerMatch)),
  };
}
