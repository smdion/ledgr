/**
 * Reconciliation checks for Performance rows against each other and the year's
 * last snapshot, per account + person. An accepted gap stays quiet only while it
 * is the gap accepted. Runs over the rows the rollups sum, inactive included.
 */
import {
  PERF_CHECK_ROUNDING,
  PERF_YEAR_END_SNAPSHOT_DAYS,
} from "@/lib/constants";
import { computeGainLoss } from "@/lib/pure/investments/returns";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { roundToCents } from "@/lib/utils/math";

export const PERF_CHECK_KINDS = [
  "unbalanced",
  "chain",
  "transfers",
  "snapshot",
] as const;
export type PerfCheckKind = (typeof PERF_CHECK_KINDS)[number];

type CheckBase = {
  /** The gap, in dollars (rounded to cents). */
  amount: number;
  /** The household accepted this gap (same amount, to the cent). */
  accepted: boolean;
};

export type PerfCheck = CheckBase &
  (
    | /** what the row's other figures give for the gain, less the `gain` entered; `endingOn` is
       *  the day of the snapshot its ending is from, null when it isn't one's */
      { kind: "unbalanced"; gain: number; endingOn: string | null }
      /** beginning − the same account's (part's) ending the year before */
    | { kind: "chain"; previousYear: number; previousEnding: number }
    /** what the year's open rollovers across tracked accounts net to */
    | { kind: "transfers" }
    /** ending − the year's last snapshot balance for the account (part) */
    | { kind: "snapshot"; snapshotDate: string; snapshotBalance: number }
  );

type Unbalanced = Extract<PerfCheck, { kind: "unbalanced" }>;

/** A row's own gain against its other figures. A difference is normal (they are entered at
 *  different times), so pages state it quietly until the household accepts it. */
export const rowDifference = (
  checks: readonly PerfCheck[] = [],
): Unbalanced | undefined =>
  checks.find((c): c is Unbalanced => c.kind === "unbalanced" && !c.accepted);

/** The days a row's gain and its balances are from, where that explains its difference. */
export type GainsBehind = { gainsOn: string; balancesOn: string };

/** Whether `year` is in progress: not closed, and the page's `currentYear` (null until a year
 *  is closed) or not over by `today`. */
const yearInProgress = (
  year: number,
  closed: ReadonlySet<number>,
  currentYear: number | null,
  today: string,
): boolean =>
  !closed.has(year) && (year === currentYear || `${year}-12-31` >= today);

/** The page's account rows, each row of a year in progress with the days that explain its
 *  gain's difference (`gainsBehind`). */
export function withGainsBehind<
  A extends { year: number; checks: readonly PerfCheck[] },
>(
  page: {
    accountRows: readonly A[];
    annualRows: readonly { year: number; isFinalized: boolean }[];
    currentYear: number | null;
    performanceLastUpdated: string | null;
  },
  today: string,
) {
  const { currentYear, performanceLastUpdated } = page;
  const updatedOn =
    performanceLastUpdated === null
      ? null
      : calendarDateOf(parseLocalDateOnly(performanceLastUpdated));
  const closed = new Set(
    page.annualRows.filter((r) => r.isFinalized).map((r) => r.year),
  );
  return page.accountRows.map((r) => ({
    ...r,
    gainsBehind: yearInProgress(r.year, closed, currentYear, today)
      ? gainsBehind(r.checks, updatedOn)
      : null,
  }));
}

/** A row of the year in progress whose ending is from a snapshot later than the last Performance
 *  update; null where the days don't explain its difference, or it has none. */
export const gainsBehind = (
  checks: readonly PerfCheck[],
  updatedOn: string | null,
): GainsBehind | null => {
  const balancesOn = rowDifference(checks)?.endingOn;
  return updatedOn && balancesOn && updatedOn < balancesOn
    ? { gainsOn: updatedOn, balancesOn }
    : null;
};

/** Whether the row's gain is as entered on purpose: the household accepted a difference, which the
 *  row still has. Its size can move since: a new snapshot moves the ending. */
export const keepsEnteredGain = (row: {
  checks?: readonly PerfCheck[];
  acceptedChecks?: Partial<Record<PerfCheckKind, unknown>>;
}): boolean =>
  !!row.acceptedChecks?.unbalanced &&
  !!row.checks?.some((c) => c.kind === "unbalanced");

/** The checks a row lists, accepted ones included: all but the gain difference. */
export const listedChecks = (checks: readonly PerfCheck[] = []): PerfCheck[] =>
  checks.filter((c) => c.kind !== "unbalanced");

/** The checks a page asks the household to look at: each listed one not accepted. */
export const openChecks = (checks: readonly PerfCheck[] = []): PerfCheck[] =>
  listedChecks(checks).filter((c) => !c.accepted);

/** A check before it's matched against what the household accepted. */
type FoundCheck = PerfCheck extends infer C
  ? C extends PerfCheck
    ? Omit<C, "accepted">
    : never
  : never;

export type CheckRow = {
  id: number;
  year: number;
  performanceAccountId: number | null;
  ownerPersonId: number | null;
  beginningBalance: number;
  totalContributions: number;
  yearlyGainLoss: number;
  endingBalance: number;
  distributions: number;
  fees: number;
  rollovers: number;
  /** Accepted gaps by kind. For `transfers` the amount is this row's own
   *  rollover: "this one has no tracked other side". */
  accepted?: Partial<Record<PerfCheckKind, number>>;
};

/** A year's last snapshot: balances per account and per (account, person). */
export type YearEndSnapshot = {
  year: number;
  date: string;
  byAccount: Map<number, number>;
  byAccountOwner: Map<string, number>;
};

export const ownerKey = (
  performanceAccountId: number,
  ownerPersonId: number | null,
) => `${performanceAccountId}|${ownerPersonId ?? ""}`;

const cents = roundToCents;
const isGap = (n: number) =>
  Math.abs(cents(n)) > PERF_CHECK_ROUNDING + Number.EPSILON;
const sameCents = (a: number | undefined, b: number) =>
  a !== undefined && Math.round(a * 100) === Math.round(b * 100);

export function performanceChecks(
  rows: CheckRow[],
  snapshots: YearEndSnapshot[],
): Map<number, PerfCheck[]> {
  const out = new Map<number, PerfCheck[]>();
  const add = (r: CheckRow, check: FoundCheck) => {
    const amountAccepted =
      check.kind === "transfers" ? r.rollovers : check.amount;
    const c = {
      ...check,
      accepted: sameCents(r.accepted?.[check.kind], amountAccepted),
    } as PerfCheck;
    out.set(r.id, [...(out.get(r.id) ?? []), c]);
  };

  // Rows per account-year (more than one: held in parts) and per
  // account-person-year (more than one: duplicates — nothing to compare).
  const count = new Map<string, number>();
  const byPart = new Map<string, CheckRow>();
  for (const r of rows) {
    if (r.performanceAccountId == null) continue;
    const account = `${r.performanceAccountId}|${r.year}`;
    const part = `${ownerKey(r.performanceAccountId, r.ownerPersonId)}|${r.year}`;
    count.set(account, (count.get(account) ?? 0) + 1);
    count.set(part, (count.get(part) ?? 0) + 1);
    byPart.set(part, r);
  }
  const inParts = (perf: number, year: number) =>
    (count.get(`${perf}|${year}`) ?? 0) > 1;
  /** The single comparable row for this account (part) in `year`. */
  const counterpart = (r: CheckRow, year: number): CheckRow | null => {
    const perf = r.performanceAccountId!;
    if (inParts(perf, r.year) !== inParts(perf, year)) return null;
    const part = `${ownerKey(perf, r.ownerPersonId)}|${year}`;
    return count.get(part) === 1 ? (byPart.get(part) ?? null) : null;
  };

  // The latest year's snapshot is its current balance; an earlier year's
  // last snapshot speaks for its ending only if taken at year end.
  const latestYear = Math.max(...snapshots.map((s) => s.year));
  const atYearEnd = (s: YearEndSnapshot) =>
    s.year === latestYear ||
    s.date >=
      `${s.year}-12-${String(31 - PERF_YEAR_END_SNAPSHOT_DAYS).padStart(2, "0")}`;
  const snapshotFor = new Map(
    snapshots.filter(atYearEnd).map((s) => [s.year, s]),
  );
  /** The row's balance in its year's snapshot; null where none speaks for it. */
  const inSnapshot = (r: CheckRow) => {
    const snap = snapshotFor.get(r.year);
    const account = r.performanceAccountId;
    if (!snap || account === null) return null;
    const own = ownerKey(account, r.ownerPersonId);
    if (count.get(`${own}|${r.year}`) !== 1) return null;
    const balance = inParts(account, r.year)
      ? snap.byAccountOwner.get(own)
      : snap.byAccount.get(account);
    return balance === undefined ? null : { date: snap.date, balance };
  };
  // Transfers net over the rollovers nobody has accepted as one-sided.
  const openNet = new Map<number, number>();
  const isOpenTransfer = (r: CheckRow) =>
    isGap(r.rollovers) && !sameCents(r.accepted?.transfers, r.rollovers);
  for (const r of rows)
    if (isOpenTransfer(r))
      openNet.set(r.year, (openNet.get(r.year) ?? 0) + r.rollovers);

  for (const r of rows) {
    const snap = inSnapshot(r);
    const offSnapshot = snap !== null && isGap(r.endingBalance - snap.balance);
    const gap = computeGainLoss(r) - r.yearlyGainLoss;
    if (isGap(gap))
      add(r, {
        kind: "unbalanced",
        amount: cents(gap),
        gain: cents(r.yearlyGainLoss),
        endingOn: snap && !offSnapshot ? snap.date : null,
      });

    if (r.performanceAccountId != null) {
      const prev = counterpart(r, r.year - 1);
      if (prev && isGap(r.beginningBalance - prev.endingBalance))
        add(r, {
          kind: "chain",
          amount: cents(r.beginningBalance - prev.endingBalance),
          previousYear: r.year - 1,
          previousEnding: cents(prev.endingBalance),
        });

      if (offSnapshot)
        add(r, {
          kind: "snapshot",
          amount: cents(r.endingBalance - snap.balance),
          snapshotDate: snap.date,
          snapshotBalance: cents(snap.balance),
        });
    }

    if (isGap(r.rollovers)) {
      const net = openNet.get(r.year) ?? 0;
      if (!isOpenTransfer(r) || isGap(net))
        add(r, {
          kind: "transfers",
          amount: cents(isOpenTransfer(r) ? net : r.rollovers),
        });
    }
  }
  return out;
}
