/** The stored SimpleFIN accounts a new account may be a re-added copy of (an
 *  institution re-added in SimpleFIN Bridge reports new ids). Ledgr never
 *  pairs them by itself: it offers the merge and a person confirms it. Pure. */
import { addDays } from "@/lib/utils/date";
import { countsInLiveBalance } from "./simplefin-feeds";

export type StoredFeedIdentity = {
  id: number;
  externalAccountId: string;
  orgName: string;
  accountName: string;
  linkedPerformanceAccountId: number | null;
  linkedSubKey: string | null;
  linkedLoanId: number | null;
  lastSeenAt: Date;
  /** When its earliest stored balance, holding or transaction was written. */
  firstHistoryAt: Date | null;
};

const hasLink = (r: StoredFeedIdentity) =>
  r.linkedPerformanceAccountId != null ||
  r.linkedSubKey != null ||
  r.linkedLoanId != null;

/** Clock slack between the app (lastSeenAt) and the database (createdAt). */
const CLOCK_SLACK_MS = 5 * 60_000;

/** The copy has history from while the row was still reported: they were
 *  two accounts side by side, not one under a new id. */
const reportedTogether = (copy: StoredFeedIdentity, row: StoredFeedIdentity) =>
  copy.firstHistoryAt !== null &&
  copy.firstHistoryAt.getTime() <= row.lastSeenAt.getTime() + CLOCK_SLACK_MS;

type StoredTxn = {
  id: number;
  externalId: string;
  posted: string;
  amount: number;
  description: string;
  pending: boolean;
  voided: boolean;
};

/** The copy's transactions that are the kept row's under a new SimpleFIN id (a re-added
 *  institution mints new ones): same amount, pending state and text (or one side redacted), on
 *  the same day first, then a day apart (a stored day can be another zone's). One to one. */
export function pairCopiedTransactions(
  kept: readonly StoredTxn[],
  copy: readonly StoredTxn[],
  redacted: string,
): { keptId: number; copyId: number; externalId: string }[] {
  const copyExts = new Set(copy.map((t) => t.externalId));
  const keptExts = new Set(kept.map((t) => t.externalId));
  const open = [...kept]
    .sort((a, b) => a.id - b.id)
    .filter((k) => !k.voided && !copyExts.has(k.externalId));
  const pairs: { keptId: number; copyId: number; externalId: string }[] = [];
  const waiting = [...copy]
    .sort((a, b) => a.id - b.id)
    .filter((c) => !keptExts.has(c.externalId));
  for (const days of [0, 1]) {
    for (const c of [...waiting]) {
      const near = [-days, 0, days].map((n) => addDays(c.posted, n));
      const i = open.findIndex(
        (k) =>
          near.includes(k.posted) &&
          k.amount === c.amount &&
          k.pending === c.pending &&
          (k.description === c.description ||
            k.description === redacted ||
            c.description === redacted),
      );
      if (i < 0) continue;
      pairs.push({
        keptId: open[i]!.id,
        copyId: c.id,
        externalId: c.externalId,
      });
      open.splice(i, 1);
      waiting.splice(waiting.indexOf(c), 1);
    }
  }
  return pairs;
}

/** When the latest sync answered: the upsert stamps every account it
 *  reports with one time, so the newest lastSeenAt is that sync's. */
export function latestSyncAt(
  rows: readonly { lastSeenAt: Date }[],
): Date | null {
  return rows.reduce<Date | null>(
    (max, r) => (max === null || r.lastSeenAt > max ? r.lastSeenAt : max),
    null,
  );
}

const reportedAt = (r: { lastSeenAt: Date }, latest: Date | null) =>
  latest !== null && r.lastSeenAt.getTime() >= latest.getTime();

type MergeFeed = StoredFeedIdentity & {
  isIncluded: boolean;
  lastBalance: number;
};

type MergeRefusal =
  | "same_row"
  | "other_institution"
  | "copy_linked"
  | "copy_excluded"
  | "copy_not_reported"
  | "kept_still_reported"
  | "reported_together"
  | "not_a_debt";

/** Why the owner can't merge `copy` into `keep`, or null when they can. The
 *  names may differ. A loan's feed takes only a debt (what the loan picker
 *  offers). */
export function mergeRefusal(
  copy: MergeFeed,
  keep: MergeFeed,
  latest: Date | null,
): MergeRefusal | null {
  if (copy.id === keep.id) return "same_row";
  if (copy.orgName === "" || copy.orgName !== keep.orgName)
    return "other_institution";
  if (hasLink(copy)) return "copy_linked";
  if (!copy.isIncluded) return "copy_excluded";
  if (!reportedAt(copy, latest)) return "copy_not_reported";
  if (reportedAt(keep, latest)) return "kept_still_reported";
  if (reportedTogether(copy, keep)) return "reported_together";
  if (keep.linkedLoanId != null && copy.lastBalance >= 0) return "not_a_debt";
  return null;
}

/** For each account, the rows it could be a re-added copy of (see
 *  mergeRefusal). Exact name matches first, then by name. */
export function readdedCandidates(rows: readonly MergeFeed[]): {
  copyId: number;
  candidates: {
    id: number;
    accountName: string;
    exactName: boolean;
    linked: boolean;
    /** Both balances are in the live total (countsInLiveBalance). */
    bothCounted: boolean;
  }[];
}[] {
  const latest = latestSyncAt(rows);
  return rows
    .map((copy) => ({
      copyId: copy.id,
      candidates: rows
        .filter((k) => mergeRefusal(copy, k, latest) === null)
        .map((k) => ({
          id: k.id,
          accountName: k.accountName,
          exactName: k.accountName === copy.accountName,
          linked: hasLink(k),
          bothCounted: countsInLiveBalance(copy) && countsInLiveBalance(k),
        }))
        .sort(
          (a, b) =>
            Number(b.exactName) - Number(a.exactName) ||
            a.accountName.localeCompare(b.accountName),
        ),
    }))
    .filter((c) => c.candidates.length > 0);
}

/** How many new accounts may be counted twice until someone confirms: an
 *  older account of the same name is offered and the total holds both. A
 *  closed account that is unchecked drops out, as do loans and debts, which
 *  the total leaves out. */
export function mayCountTwice(
  offered: ReturnType<typeof readdedCandidates>,
): number {
  return offered.filter((o) =>
    o.candidates.some((c) => c.exactName && c.bothCounted),
  ).length;
}
