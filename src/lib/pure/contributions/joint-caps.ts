/** Joint rows of a limited type: by law an account has one owner, so a joint one holds one owner's
 *  limit, whoever has the most room left; all together stay within everyone's room. That bounds
 *  their total, not who owns which: two can pass that no choice of owners fits. */
import { safeDivide, sumBy } from "@/lib/utils/math";
import { participantOf } from "./already-in";
import type { CapRow } from "./contribution-caps.types";

/** A person's limit: its base and the catch-up on top. */
export type LimitSize = { base: number; catchup: number };

/** One person's share of a limit group. `ownRoom`: limit only their rows may fill (a
 *  spouse's catch-up in a shared family group); `employerAt(f)`: their counting employer
 *  money when employee money is `employee × f`. */
export type Participant = {
  personId: number;
  rowIndex: number[];
  employee: number;
  employerAt: (factor: number) => number;
  ownRoom: number;
};

/** Whose room a row counts against: its person's, or a joint row's account's one unknown owner's
 *  (a row of no known account is an account of its own). */
export const limitHolder = (row: {
  id: number;
  personId: number | null;
  performanceAccountId: number | null;
}): string => {
  if (row.personId !== null) return `person:${row.personId}`;
  const account = row.performanceAccountId;
  return account === null ? `row:${row.id}` : `account:${account}`;
};

const BISECT_STEPS = 60;

/** The most employee money `p` can put in when the shared part has `room`
 *  left for them (others' shares taken off). */
export function maxEmployeeFor(p: Participant, room: number): number {
  const fits = (e: number) => {
    const employer = p.employerAt(safeDivide(e, p.employee));
    return Math.max(0, e + employer - p.ownRoom) <= room;
  };
  if (!fits(0)) return 0;
  let hi = Math.max(1, room + p.ownRoom);
  while (fits(hi)) hi *= 2;
  // Largest e that fits = just under the smallest that doesn't.
  let lo = 0;
  for (let k = 0; k < BISECT_STEPS; k++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** The one base the people sharing a limit (`pooled`) have between them; none sharing: 0. */
const sharedBase = (pooled: readonly LimitSize[]) =>
  sumBy(pooled.slice(0, 1), (z) => z.base);

/** The household's limit from per-person sizes: a shared family limit (`pooled`) counts its
 *  base once plus each spouse's catch-up; anyone else's (`own`) counts whole. */
export const householdOf = (
  pooled: readonly LimitSize[],
  own: readonly LimitSize[] = [],
) =>
  sharedBase(pooled) +
  sumBy(pooled, (z) => z.catchup) +
  sumBy(own, (z) => z.base + z.catchup);

/** Someone a joint account can belong to: their limit's size, whether they share a family limit,
 *  and the money their own rows hold. */
type Owner = { size: LimitSize; pooled: boolean; money: number };

/** What the owned rows leave: one owner's limit and the room in it (whoever has the most, then the
 *  larger limit), and everyone's room together. A shared limit's owners are the spouses alone. */
function roomLeft(owners: readonly Owner[]) {
  const pool = owners.filter((o) => o.pooled);
  const past = (o: Owner) => Math.max(0, o.money - o.size.catchup);
  const shared = sharedBase(pool.map((o) => o.size)) - sumBy(pool, past);
  const ownCatchup = (o: Owner) => Math.max(0, o.size.catchup - o.money);
  const rooms = (pool.length > 0 ? pool : owners).map((o) => {
    const limit = o.size.base + o.size.catchup;
    const room = o.pooled
      ? Math.max(0, shared) + ownCatchup(o)
      : limit - o.money;
    return { limit, room: Math.max(0, room) };
  });
  const one = rooms.reduce((best, r) =>
    r.room > best.room || (r.room === best.room && r.limit > best.limit)
      ? r
      : best,
  );
  const all =
    pool.length > 0
      ? Math.max(0, shared) + sumBy(pool, ownCatchup)
      : sumBy(rooms, (r) => r.room);
  return { ...one, all };
}

/** The pass's running figures by row index, as the joint rows' caps write them. */
type JointState = {
  kept: number[];
  factorOf: number[];
  limitOf: (number | null)[];
  maxOf: (number | null)[];
  householdLimitOf: { householdLimit?: number }[];
};

/** Holds a limit group's joint rows (`joint`) to what `owners`' limits leave, in place. Returns
 *  the group's household limit: that of the owned rows' people (`owned`) and one owner's for each
 *  joint account, at most everyone's. */
export function holdJointRows(
  rows: readonly CapRow[],
  joint: readonly number[],
  terms: {
    owners: readonly Owner[];
    owned: number;
    employerOf: (index: readonly number[], factor?: number) => number;
  },
  { kept, factorOf, limitOf, maxOf, householdLimitOf }: JointState,
): number {
  const { owners, owned, employerOf } = terms;
  const { limit, room, all } = roomLeft(owners);
  const accounts = new Map<string, number[]>();
  for (const i of joint) {
    const { id, account = null } = rows[i]!;
    const row = { id, personId: null, performanceAccountId: account };
    const key = limitHolder(row);
    accounts.set(key, [...(accounts.get(key) ?? []), i]);
  }
  /** Employer money at `factor` on the rows as cut so far: an account's rows share one cut. */
  const employerNow = (index: readonly number[], factor = 1) =>
    sumBy([...accounts.values()], (account) => {
      const held = index.filter((i) => account.includes(i));
      return held.length > 0
        ? employerOf(held, factor * factorOf[held[0]!]!)
        : 0;
    });
  /** The rows held to `left`, and the most employee money they can put in within it. */
  const hold = (index: readonly number[], left: number) => {
    const size = { base: left, catchup: 0 };
    const part = participantOf(-1, rows, index, kept, employerNow, size, false);
    const most = maxEmployeeFor(part, left);
    const factor = part.employee > most ? most / part.employee : 1;
    for (const i of part.rowIndex) {
      kept[i] = kept[i]! * factor;
      factorOf[i] = factorOf[i]! * factor;
    }
    return most;
  };
  for (const account of accounts.values()) hold(account, room);
  hold(joint, all);
  // An account's most: one owner's room, or what the other joint accounts leave of everyone's.
  const moneyIn = (index: readonly number[]) =>
    sumBy(index, (i) => kept[i]!) + employerNow(index);
  const together = moneyIn(joint);
  for (const account of accounts.values()) {
    const left = all - (together - moneyIn(account));
    const most = hold(account, Math.max(0, Math.min(room, left)));
    for (const i of account) {
      limitOf[i] = limit;
      maxOf[i] = most;
    }
  }
  const sizes = (pooled: boolean) =>
    owners.filter((o) => o.pooled === pooled).map((o) => o.size);
  const householdLimit = Math.min(
    householdOf(sizes(true), sizes(false)),
    owned + limit * accounts.size,
  );
  for (const i of joint) householdLimitOf[i] = { householdLimit };
  return householdLimit;
}
