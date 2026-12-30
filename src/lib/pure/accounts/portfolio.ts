/**
 * Pure business logic for portfolio snapshot operations.
 * No DB or I/O dependency.
 */
import { toNumber } from "@/lib/utils/numbers";
import {
  parentCategoryFor,
  type AccountCategory,
  type ParentCategory,
} from "@/lib/config/account-types";
import type { PortfolioTaxType } from "@/lib/config/enum-values";

/** A snapshot row's sub-account identity (see {@link snapshotAccountKey}). */
type SubAccountIdentity = {
  performanceAccountId: number | null;
  taxType: string;
  subType: string | null;
  /** Null = joint (no single owner). */
  ownerPersonId: number | null;
};

/**
 * Build a set of account keys that were inactive in a previous snapshot.
 * Used to carry forward isActive=false status to new snapshots.
 */
export function buildPrevInactiveKeys(
  prevAccounts: (SubAccountIdentity & { isActive: boolean })[],
): Set<string> {
  const keys = new Set<string>();
  for (const pa of prevAccounts)
    if (!pa.isActive) keys.add(snapshotAccountKey(pa));
  return keys;
}

/**
 * A sub-account's identity across snapshots and for SimpleFIN links: tracked account, tax
 * type, subType and owner (two people's Roth rows in one IRA differ). `label` is display only.
 */
export function snapshotAccountKey(account: SubAccountIdentity): string {
  return `${account.performanceAccountId ?? ""}_${account.taxType}_${account.subType ?? ""}_${account.ownerPersonId ?? ""}`;
}

/**
 * Resolve whether a snapshot account should be active based on previous snapshot carry-forward.
 */
export function resolveAccountActiveStatus(
  account: SubAccountIdentity,
  prevInactiveKeys: Set<string>,
): boolean {
  return !prevInactiveKeys.has(snapshotAccountKey(account));
}

/**
 * Compute ending balances by performance account ID from snapshot accounts.
 * Groups accounts by performanceAccountId and sums their amounts.
 * Returns the map plus a set of IDs that had duplicates (for logging).
 */
export function computeSnapshotEndingBalances(
  snapshotAccounts: { performanceAccountId: number | null; amount: string }[],
): Map<number, number> {
  const totals = new Map<number, number>();
  for (const a of snapshotAccounts) {
    if (a.performanceAccountId) {
      totals.set(
        a.performanceAccountId,
        (totals.get(a.performanceAccountId) ?? 0) + toNumber(a.amount),
      );
    }
  }
  return totals;
}

/**
 * Zero the amount of accounts whose linked performance account is closed, for a new
 * snapshot. Zeroed, not omitted, so the period return doesn't book the balance as a loss.
 */
export function resolveSnapshotAccountAmounts<
  T extends {
    performanceAccountId?: number | null;
    amount: string | number;
  },
>(accounts: T[], activeMasterIds: Set<number>): T[] {
  return accounts.map((a) =>
    a.performanceAccountId != null &&
    !activeMasterIds.has(a.performanceAccountId)
      ? { ...a, amount: "0" }
      : a,
  );
}

/** Whether a snapshot of that day takes the balances its linked apps report, and sends the
 *  budget app its own. They know only today's balances, so an earlier day takes none. */
export function takesLinkedBalances(
  snapshotDate: string,
  today: string,
): boolean {
  return snapshotDate >= today;
}

/** A row of the snapshot before, its type and category as the stored text. */
type HeldRow<Stored> = SubAccountIdentity & {
  institution: string;
  accountType: Stored;
  parentCategory: Stored;
};

/** A snapshot account's parent category: its account type's own, else its linked
 *  master record's, else the one sent, else the one this row had in `previousRows`
 *  (never a fixed default). Null: a new row that needs one. */
export function resolveSnapshotParentCategory<Stored extends string>(
  account: {
    parentCategory?: ParentCategory;
    institution: string;
    taxType: PortfolioTaxType;
    accountType: AccountCategory;
    subType?: string | null;
    ownerPersonId: number | null;
    performanceAccountId?: number | null;
  },
  perfCatMap: Map<number, string>,
  previousRows: readonly HeldRow<Stored>[],
): string | null {
  const linked = account.performanceAccountId
    ? perfCatMap.get(account.performanceAccountId)
    : undefined;
  const own = parentCategoryFor(
    account.accountType,
    linked ?? account.parentCategory,
  );
  if (own) return own;
  // The institution and type tell apart the rows no tracked account holds.
  const key = snapshotAccountKey({
    ...account,
    subType: account.subType ?? null,
    performanceAccountId: account.performanceAccountId ?? null,
  });
  const held = previousRows.find(
    (row) =>
      row.institution === account.institution &&
      row.accountType === account.accountType &&
      snapshotAccountKey(row) === key,
  );
  return held?.parentCategory ?? null;
}
