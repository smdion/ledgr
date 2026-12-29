/** Joint rows of a limited type: by law an account has one owner, so a joint one holds one owner's
 *  limit, whoever has the most room left; all together stay within everyone's room. That bounds
 *  their total, not who owns which: two can pass that no choice of owners fits. */
import { sumBy } from "@/lib/utils/math";
import {
  type HeldMoney,
  holdToLimit,
  type LimitSize,
  mostFor,
} from "./already-in";
import type { CapRow } from "./contribution-caps.types";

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
  kept: HeldMoney;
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
    employerCounts: boolean;
  },
  { kept, limitOf, maxOf, householdLimitOf }: JointState,
): number {
  const { owners, owned, employerCounts } = terms;
  const { limit, room, all } = roomLeft(owners);
  const accounts = new Map<string, number[]>();
  for (const i of joint) {
    const { id, account = null } = rows[i]!;
    const row = { id, personId: null, performanceAccountId: account };
    const key = limitHolder(row);
    accounts.set(key, [...(accounts.get(key) ?? []), i]);
  }
  /** The rows held to `left`, as one holder's part. */
  const hold = (index: readonly number[], left: number) => {
    const holder = { personId: -1, rows: [...index], ownRoom: 0 };
    return holdToLimit(rows, [holder], left, employerCounts, kept)[0]!;
  };
  for (const account of accounts.values()) hold(account, room);
  const every = hold(joint, all);
  const together = every.employee + every.fixed;
  // An account's most: one owner's room, or what the other joint accounts leave of everyone's.
  for (const account of accounts.values()) {
    const part = hold(account, Infinity);
    const left = all - (together - part.employee - part.fixed);
    const most = mostFor(part, Math.min(room, left));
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
