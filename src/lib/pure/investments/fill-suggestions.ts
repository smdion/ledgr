/**
 * Per-row suggestions for the three fills (portfolio snapshot, Performance rows,
 * Roth-basis rows) from what SimpleFIN sent since each was last filled. Flow
 * arithmetic lives in flow-suggestions.ts.
 */
import { roundToCents } from "@/lib/utils/math";
import { HALF_CENT } from "@/lib/constants";
import { addDays } from "@/lib/utils/date";
import {
  attributeFeeds,
  flowsSinceFill,
  initialBaseline,
  reduceBasis,
  splitContributions,
  type ContributionMix,
  type FeedAccount,
  type FlowRow,
  type SubAccountRef,
} from "./flow-suggestions";
import {
  type AccountMoney,
  accountTotal,
} from "../contributions/account-money-shares";
import { sentTransactions } from "../sync/simplefin-feeds";
import type { NewMoney } from "../net-worth/snapshot-suggestions";

/** A classified transaction as the fills read it. */
export type FillRow = FlowRow & {
  simplefinAccountId: number;
  pending: boolean;
  voided: boolean;
  uncertain: boolean;
  /** Probably money already recorded (in Performance) as moved in from this account. */
  recordedMoveFrom: string | null;
};

/** What the fill ledger kept for one year of the basis fill (see server/services/sync/fill-ledger.ts). */
type FillLedger = {
  baselines: Readonly<Record<number, string>>;
  counted: Readonly<Record<string, string>>;
};

/**
 * Deposits that are probably money the household already recorded (in
 * Performance) as moved in from another account count for nothing in a
 * fill — kind "other", so one counted by an earlier fill is taken back out.
 */
export function withoutRecordedMoves<
  R extends { recordedMoveFrom: string | null; kind: string },
>(rows: readonly R[]): R[] {
  return rows.map((r) =>
    r.recordedMoveFrom ? { ...r, kind: "other" as const } : r,
  );
}

/** What a fill leaves out as already-recorded moves, after `after`. */
export function recordedMovesSince(
  rows: readonly FillRow[],
  after: string,
): { amount: number; from: string } | null {
  const left = rows.filter(
    (r) => r.recordedMoveFrom && r.posted > after && !r.pending && !r.voided,
  );
  return left.length === 0
    ? null
    : {
        amount: roundToCents(left.reduce((t, r) => t + r.amount, 0)),
        from: left[0]!.recordedMoveFrom!,
      };
}

/** First day SimpleFIN transactions reach, when that's after `baseline`'s next day. */
export function gapAfter(coverageStart: string | null, baseline: string) {
  return coverageStart === null || coverageStart > addDays(baseline, 1)
    ? coverageStart
    : null;
}

/** How many rows each tracked account has (one per person, or one in all). */
export function rowsPerAccount(
  rows: readonly { performanceAccountId: number }[],
): Map<number, number> {
  const n = new Map<number, number>();
  for (const r of rows)
    n.set(r.performanceAccountId, (n.get(r.performanceAccountId) ?? 0) + 1);
  return n;
}

/** The day an account's feeds all report a balance for: the earliest of theirs. */
export const reportedDay = (
  feeds: readonly { balanceDay: string | null }[],
  today: string,
): string => feeds.map((f) => f.balanceDay ?? today).sort()[0] ?? today;

/**
 * Contributions since the snapshot into an account's whole-account feeds, split
 * by the paycheck setup (or the plan's since then for balance-only feeds). Null with no
 * setup, no snapshot, or a snapshot too old for this year's setup.
 */
export function snapshotNewMoney(a: {
  mix: ContributionMix | undefined;
  snapshotDate: string | null;
  snapshotTooOld: boolean;
  /** The account's whole-account feeds. */
  feeds: readonly { id: number; balanceDay: string | null }[];
  /** Feeds that sent a transaction recently. */
  sendsTransactions: boolean;
  /** Settled contributions after the snapshot, all feeds. */
  contributions: readonly FillRow[];
  /** The plan that came due after the snapshot, through a day (plannedSince). */
  plannedThrough: (day: string) => AccountMoney;
  today: string;
}): NewMoney | null {
  const m = a.mix;
  if (!m || !a.snapshotDate || a.snapshotTooOld) return null;
  const all = m.employeePreTax + m.employeeRoth + m.employeeOther + m.employer;
  if (all <= 0) return null;
  const ids = a.feeds.map((f) => f.id);
  // Only money the reported balance already includes.
  const asOf = reportedDay(a.feeds, a.today);
  const balanceOnly = !a.sendsTransactions;
  // Deposits on the snapshot day itself are taken to be in the snapshot.
  const total = balanceOnly
    ? accountTotal(a.plannedThrough(asOf))
    : a.contributions
        .filter((r) => ids.includes(r.simplefinAccountId) && r.posted <= asOf)
        .reduce((t, r) => t + r.amount, 0);
  const part = (v: number) => (total * v) / all;
  return {
    employeeRoth: part(m.employeeRoth),
    employeePreTax: part(m.employeePreTax),
    employeeOther: part(m.employeeOther),
    employer: part(m.employer),
    employerRoth: part(m.employerRoth),
    estimated: balanceOnly,
  };
}

/** A Performance row's stored figures (numbers). */
type StoredPerformanceRow = {
  id: number;
  performanceAccountId: number;
  ownerPersonId: number | null;
  totalContributions: number;
  employerContributions: number;
  distributions: number;
  fees: number;
  rollovers: number;
};

/**
 * What one row's money is known by: its own feeds and their transactions, the day its stored figures
 * run through (Dec 31 of last year when nothing is recorded), and the day after which the plan
 * counts: that day, or its feeds' latest transaction when later.
 */
export function recordDays(
  r: Pick<StoredPerformanceRow, "performanceAccountId" | "ownerPersonId"> & {
    figuresThrough: string | null;
  },
  c: {
    year: number;
    rowsOnAccount: number;
    feeds: readonly FeedAccount[];
    subs: readonly SubAccountRef[];
    /** The year's transactions, all feeds. */
    flows: readonly FillRow[];
    /** The first day each feed's transactions reach, by feed; none before any sync. */
    coverage: ReadonlyMap<number, string>;
  },
) {
  const day = r.figuresThrough ?? `${c.year - 1}-12-31`;
  const feed = attributeFeeds(r, c.rowsOnAccount, c.feeds, c.subs);
  const flows = c.flows.filter((f) =>
    feed.feedIds.includes(f.simplefinAccountId),
  );
  const latest = flows
    .filter((f) => !f.pending && !f.voided && f.posted > day)
    .map((f) => f.posted)
    .sort()
    .at(-1);
  const [reaches] = feed.feedIds
    .flatMap((id) => c.coverage.get(id) ?? [])
    .sort();
  const coveredFrom = gapAfter(reaches ?? null, day);
  return {
    feed,
    flows,
    day,
    known: latest ?? day,
    /** First day its transactions reach, when days after `day` come before it. */
    coveredFrom,
    /** The last of those days, when its feeds have sent a transaction since. */
    uncoveredTo:
      latest !== undefined && coveredFrom !== null
        ? addDays(coveredFrom, -1)
        : null,
  };
}

/** One Performance row's suggestion: what's new since its day, added onto the stored figures. */
export function suggestPerformanceRow(
  r: StoredPerformanceRow,
  c: Omit<ReturnType<typeof recordDays>, "known" | "uncoveredTo"> & {
    accountMix: ContributionMix | null;
    /** The plan since the row's day through `through`; null when no contribution pays into it. */
    planned: (AccountMoney & { through: string }) | null;
    /** Transactions earlier fills counted, and how. */
    counted: Readonly<Record<string, string>>;
    lastTransactionDay: ReadonlyMap<number, string>;
    /** The row's year is over. */
    yearOver: boolean;
  },
) {
  const { feed, flows: mine, day } = c;
  const { totals: t, counted } = flowsSinceFill(
    withoutRecordedMoves(mine),
    c.counted,
    day,
  );
  const split = splitContributions(t.contributions, c.accountMix, false);
  // Linked, but the institution has never sent a transaction.
  const balanceOnly =
    feed.status === "linked" &&
    !sentTransactions(feed.feedIds, c.lastTransactionDay);
  // No feed (or a balance-only one): what the paycheck setup should have sent instead.
  const estimate =
    (feed.status === "none" || balanceOnly) && c.planned
      ? {
          employee: c.planned.contributions,
          employer: c.planned.employerMatch,
          through: c.planned.through,
        }
      : null;
  // With no estimate, the plan adds nothing.
  const plan = estimate ?? { employee: 0, employer: 0 };
  const storedEmployee = r.totalContributions - r.employerContributions;
  const seen = {
    employee: storedEmployee + split.employee,
    employer: r.employerContributions + split.employer,
  };
  return {
    accountPerformanceId: r.id,
    performanceAccountId: r.performanceAccountId,
    feed: feed.status,
    /** Linked, but the institution sends only a balance. */
    balanceOnly,
    /** New money is counted after this day. */
    since: day,
    missingBefore: estimate ? null : c.coveredFrom,
    added: { ...t, ...split },
    estimate,
    /** Deposits left out as money already recorded as moved in. */
    leftOut: recordedMovesSince(mine, day),
    uncertainCount: mine.filter(
      (f) => f.uncertain && !f.voided && f.posted > day,
    ).length,
    suggested: {
      employeeContrib: roundToCents(seen.employee + plan.employee),
      employerContributions: roundToCents(seen.employer + plan.employer),
      distributions: roundToCents(r.distributions + t.distributions),
      rollovers: roundToCents(r.rollovers + t.rollovers),
      fees: roundToCents(r.fees + t.fees),
      endingBalance: c.yearOver ? null : feed.balance,
    },
    /** The feed has a balance, but it is from after the year. */
    balanceTooLate: c.yearOver && feed.balance !== null,
    counted,
    /** The day these figures run through once saved. */
    filledThrough: estimate?.through ?? day,
  };
}

/** A Roth-basis row's stored figures (numbers). */
type StoredBasisRow = {
  id: number;
  performanceAccountId: number;
  ownerPersonId: number;
  contributionBasis: number;
  conversionBasis: number;
  /** Carried forward at year end. */
  isSeeded: boolean;
  /** The household's day it was last saved. */
  updatedDay: string;
  /** Same account and owner's row last year, if any. */
  prior: { contributionBasis: number; conversionBasis: number } | null;
};

/**
 * One Roth-basis row's suggestion: Roth contributions and conversions no
 * saved fill has counted, added onto the stored figures; money out of an
 * all-Roth feed reduces them (contributions first, then conversions).
 */
export function suggestBasisRow(
  r: StoredBasisRow,
  c: {
    year: number;
    rowsOnAccount: number;
    feeds: readonly FeedAccount[];
    subs: readonly (SubAccountRef & { taxType: string | null })[];
    accountMix: ContributionMix | null;
    ledger: FillLedger;
    flows: readonly FillRow[];
    coverageStart: string | null;
    /** Whether a tax type is a tax-free (Roth) bucket. */
    isRothTaxType: (taxType: string) => boolean;
  },
) {
  // A row carried forward at year end — or saved later but still holding
  // last year's figures — hasn't seen this year's money.
  const sameAsLastYear =
    r.prior !== null &&
    Math.abs(r.prior.contributionBasis - r.contributionBasis) < HALF_CENT &&
    Math.abs(r.prior.conversionBasis - r.conversionBasis) < HALF_CENT;
  const baseline =
    c.ledger.baselines[r.id] ??
    initialBaseline(c.year, r.updatedDay, r.isSeeded || sameAsLastYear);
  const feed = attributeFeeds(r, c.rowsOnAccount, c.feeds, c.subs);
  const isRoth = (key: string | null) => {
    const accountSubs = c.subs.filter(
      (s) => s.performanceAccountId === r.performanceAccountId,
    );
    const relevant = key
      ? accountSubs.filter((s) => s.key === key)
      : accountSubs;
    return (
      relevant.length > 0 &&
      relevant.every((s) => s.taxType !== null && c.isRothTaxType(s.taxType))
    );
  };
  let roth = 0;
  let conversions = 0;
  let outflow = 0;
  let estimated = false;
  let count = 0;
  const counted: Record<string, string> = {};
  const leftOut: { amount: number; from: string | null } = {
    amount: 0,
    from: null,
  };
  for (const id of feed.feedIds) {
    const f = c.feeds.find((x) => x.id === id)!;
    const accountIsRoth = isRoth(f.subKey);
    const feedRows = c.flows.filter((x) => x.simplefinAccountId === id);
    const { totals: t, counted: got } = flowsSinceFill(
      withoutRecordedMoves(feedRows),
      c.ledger.counted,
      baseline,
    );
    const out = recordedMovesSince(feedRows, baseline);
    if (out) {
      leftOut.amount += out.amount;
      leftOut.from ??= out.from;
    }
    Object.assign(counted, got);
    const split = splitContributions(
      t.contributions,
      c.accountMix,
      accountIsRoth,
    );
    roth += split.employeeRoth;
    estimated ||= split.estimated && split.employeeRoth !== 0;
    conversions += t.conversionsIn;
    // Money leaving a mixed (Roth + pre-tax) account can't be pinned to the
    // Roth part, so only all-Roth feeds reduce basis.
    if (accountIsRoth) outflow += t.distributions + t.transfersOut;
    count += t.count;
  }
  const suggested = reduceBasis(
    {
      contributionBasis: r.contributionBasis + roth,
      conversionBasis: r.conversionBasis + conversions,
    },
    outflow,
  );
  return {
    accountBasisId: r.id,
    performanceAccountId: r.performanceAccountId,
    ownerPersonId: r.ownerPersonId,
    baseline,
    missingBefore: gapAfter(c.coverageStart, baseline),
    /** Deposits left out as money already recorded as moved in. */
    leftOut:
      leftOut.amount !== 0 && leftOut.from
        ? { amount: roundToCents(leftOut.amount), from: leftOut.from }
        : null,
    feed: feed.status,
    added: {
      contributions: roundToCents(roth),
      conversions: roundToCents(conversions),
      outflow: roundToCents(outflow),
      estimated,
      count,
    },
    suggested,
    counted,
  };
}
