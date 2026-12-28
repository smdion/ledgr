/**
 * Pushes portfolio snapshot balances to a budget API: per remoteAccountId, one transaction of
 * (snapshot sum − live balance) tagged `snapshot:{id}`. `create` skips tagged groups; `resync`
 * deletes the tags first. An error aborts and deletes the run's own new transactions.
 */

import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { roundToCents } from "@/lib/utils/math";
import { linkedByRemote, mappedAccounts } from "@/lib/utils/mapped-accounts";
import {
  loadPortfolioParts,
  type PortfolioPart,
} from "@/server/services/sync/portfolio-parts";
import type { AccountMapping } from "@/lib/db/schema";
import type { BudgetAPIClient } from "@/lib/budget-api";
import type { NewBudgetTransaction } from "@/lib/budget-api/types";
import { BudgetApiError } from "@/lib/budget-api";
import { WriteStopped, nothingChanged } from "@/lib/budget-api/errors";
import { formatCurrency } from "@/lib/utils/format";
import { log } from "@/lib/logger";
import type { Db } from "@/lib/db";

export type PushSnapshotMode = "create" | "resync";

type PushSnapshotResult = {
  groupsPosted: number;
  groupsSkipped: number;
  groupsCleaned: number;
};

type GroupAggregate = {
  remoteAccountId: string;
  total: number;
  contributorLabels: string[];
};

/** Build the memo tag used for idempotency / cleanup matching. */
export function snapshotMemoTag(snapshotId: number): string {
  return `snapshot:${snapshotId}`;
}

/**
 * The memo posted on budget transactions: the snapshot tag is the idempotency key, followed by
 * the contributing mappings' labels (the transaction date carries the timing).
 */
function buildMemo(snapshotId: number, contributorLabels: string[]): string {
  const tag = snapshotMemoTag(snapshotId);
  return `Ledgr ${tag} - ${contributorLabels.join(", ")}`;
}

/**
 * One entry per budget account that has a linked part in this snapshot: those parts, each
 * once. A mapping without a `performanceAccountId` is skipped (re-link it in Settings →
 * Integrations). Refuses when it's unclear where a part goes. Pure.
 */
function linkedTotals(
  mappings: AccountMapping[],
  parts: PortfolioPart[],
): GroupAggregate[] {
  const pushed = mappings.filter(
    (m) =>
      (m.syncDirection === "push" || m.syncDirection === "both") &&
      m.performanceAccountId != null,
  );
  const byRemote = [...linkedByRemote(pushed, parts)];
  const remotesOf = (part: PortfolioPart) =>
    byRemote.filter(([, linked]) => linked.accounts.includes(part)).length;
  const unclear = pushed.find((m) => isUnclearLink(m, parts, remotesOf));
  if (unclear)
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: `Nothing was sent. Ledgr can't tell which budget account gets the money in ${unclear.localName}. In Settings → Integrations, remove all of that account's links. Then link each owner's part again, to one budget account.`,
    });
  return byRemote
    .filter(([, linked]) => linked.accounts.length > 0)
    .map(([remoteAccountId, linked]) => ({
      remoteAccountId,
      total: linked.accounts.reduce((sum, part) => sum + part.balance, 0),
      contributorLabels: [
        ...new Set(
          linked.mappings
            .filter((m) => mappedAccounts(m, parts).length > 0)
            .map((m) => m.localName),
        ),
      ],
    }));
}

/** Two budget accounts would both get this link's part, so it would count twice. Or its
 *  owner has no part here while the account holds one that nothing links: that part can
 *  be this link's, under a new owner. */
function isUnclearLink(
  m: AccountMapping,
  parts: PortfolioPart[],
  remotesOf: (part: PortfolioPart) => number,
): boolean {
  const linked = mappedAccounts(m, parts);
  if (linked.length > 0) return linked.some((part) => remotesOf(part) > 1);
  return parts.some(
    (part) =>
      part.performanceAccountId === m.performanceAccountId &&
      remotesOf(part) === 0,
  );
}

/**
 * Push a snapshot's balances to the budget API. See module docs for semantics.
 */
export async function pushSnapshotToBudgetApi(input: {
  db: Db;
  snapshotId: number;
  snapshotDate: string;
  mappings: AccountMapping[];
  client: BudgetAPIClient;
  mode: PushSnapshotMode;
  asOfDate: Date;
}): Promise<PushSnapshotResult> {
  const { db, snapshotId, snapshotDate, mappings, client, mode } = input;

  const parts = await loadPortfolioParts(db, snapshotId);
  const groups = linkedTotals(mappings, parts);

  if (groups.length === 0) {
    return { groupsPosted: 0, groupsSkipped: 0, groupsCleaned: 0 };
  }

  const tag = snapshotMemoTag(snapshotId);
  // since_date for the transaction list query: broad enough to catch any
  // already-tagged transaction. Tracking accounts have low transaction
  // volume so a 10-year window is cheap.
  const sinceDate = `${asOfYear(input.asOfDate) - 10}-01-01`;

  // ── Phase 1: scan + (resync only) cleanup ──────────────────────────────
  // Only the accounts in the current mapping set are scanned; orphan tags from
  // removed mappings are left alone.
  const skippedRemoteAccountIds = new Set<string>();
  let groupsCleaned = 0;
  const cleanupFailures: Array<{ transactionId: string; error: string }> = [];
  const cleanupDeleted: string[] = [];
  let cleanupCause: unknown;

  // Every account is listed before anything is deleted: a list that fails
  // on the third group must not leave the first two cleaned out.
  const taggedByGroup: Array<{
    group: (typeof groups)[number];
    tagged: Array<{ id: string }>;
  }> = [];
  for (const group of groups) {
    let existing;
    try {
      existing = await client.getAccountTransactions(
        group.remoteAccountId,
        sinceDate,
      );
    } catch (cause) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: `Failed to list transactions on ${group.remoteAccountId}: ${errorMessage(cause)}`,
        cause: nothingChanged(cause),
      });
    }

    // Use exact token match to avoid "snapshot:1" matching "snapshot:10".
    const tagged = existing.filter((t) =>
      (t.memo ?? "").split(/\s+/).includes(tag),
    );
    if (tagged.length === 0) continue;

    if (mode === "create") {
      skippedRemoteAccountIds.add(group.remoteAccountId);
      continue;
    }
    taggedByGroup.push({ group, tagged });
  }

  for (const { tagged } of taggedByGroup) {
    // resync: delete each tagged transaction. Track successes and failures
    // so we can surface a precise reconciliation message on abort.
    for (const taggedTx of tagged) {
      try {
        await client.deleteTransaction(taggedTx.id);
        cleanupDeleted.push(taggedTx.id);
      } catch (cause) {
        cleanupFailures.push({
          transactionId: taggedTx.id,
          error: errorMessage(cause),
        });
        cleanupCause ??= cause;
      }
    }
    groupsCleaned++;
  }

  if (cleanupFailures.length > 0) {
    log("error", "snapshot_resync_cleanup_failed", {
      snapshotId,
      deleted: cleanupDeleted,
      failed: cleanupFailures,
    });
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        `Resync cleanup partially failed for snapshot ${snapshotId}. ` +
        `Deleted ${cleanupDeleted.length} transactions, but ${cleanupFailures.length} could not be deleted: ` +
        cleanupFailures
          .map((f) => `${f.transactionId} (${f.error})`)
          .join("; ") +
        ". Reconcile the failed transactions manually in your budget app before retrying.",
      cause: new WriteStopped(
        "Resync cleanup partially failed",
        [
          cleanupDeleted.length > 0 &&
            `Deleted ${adjustments(cleanupDeleted.length, "old")}.`,
          `${adjustments(cleanupFailures.length, "old")} couldn't be deleted.`,
          "Sync the snapshot again to fix it.",
        ]
          .filter(Boolean)
          .join(" "),
        cleanupCause,
      ),
    });
  }

  // ── Phase 2: post deltas ────────────────────────────────────────────────
  // Track created transactions so we can roll back on later failure.
  const createdTransactionIds: Array<{
    remoteAccountId: string;
    transactionId: string;
  }> = [];
  let groupsPosted = 0;
  // The transaction being created when a failure hit: its write may have
  // landed even though no id came back (a lost or unreadable response).
  let inFlight: NewBudgetTransaction | null = null;
  // Fresh per push, so an adjustment an earlier run deleted can't reserve
  // this run's import id; runs are matched by the memo's snapshot tag.
  const importKey = randomUUID();

  try {
    for (const group of groups) {
      if (
        mode === "create" &&
        skippedRemoteAccountIds.has(group.remoteAccountId)
      ) {
        continue;
      }
      // Read the balance live (resync just deleted transactions, so the cache is
      // stale), as of the snapshot's date, so later-dated activity can't move it.
      const currentBalance = await client.getAccountBalance(
        group.remoteAccountId,
        snapshotDate,
      );
      const difference = roundToCents(group.total - currentBalance);
      const memo = buildMemo(snapshotId, group.contributorLabels);
      inFlight = {
        importKey,
        accountId: group.remoteAccountId,
        date: snapshotDate,
        amount: difference,
        payeeName: "Portfolio Sync",
        memo,
        cleared: true,
        reconciled: true,
        approved: true,
      };
      const transactionId = await client.createTransaction(inFlight);
      inFlight = null;
      createdTransactionIds.push({
        remoteAccountId: group.remoteAccountId,
        transactionId,
      });
      groupsPosted++;
    }
  } catch (cause) {
    // Rollback: delete every transaction we just created.
    const rollbackFailures: Array<{ transactionId: string; error: string }> =
      [];
    // A create that failed may still have been applied: look it up by its
    // import id, so it's rolled back too instead of left behind.
    let unverified = "";
    if (inFlight && !rejectedBeforeRunning(cause)) {
      try {
        const landed = await client.findCreatedTransaction(inFlight);
        if (landed)
          createdTransactionIds.push({
            remoteAccountId: inFlight.accountId,
            transactionId: landed,
          });
      } catch (lookupCause) {
        unverified = ` The last adjustment (account ${inFlight.accountId}, ${inFlight.date}, ${formatCurrency(inFlight.amount)}) may have been posted; couldn't check (${errorMessage(lookupCause)}): look for it in your budget app.`;
      }
    }
    for (const created of createdTransactionIds) {
      try {
        await client.deleteTransaction(created.transactionId);
      } catch (rollbackCause) {
        rollbackFailures.push({
          transactionId: created.transactionId,
          error: errorMessage(rollbackCause),
        });
      }
    }
    log("error", "snapshot_push_aborted", {
      snapshotId,
      mode,
      cause: errorMessage(cause),
      rolledBack: createdTransactionIds.length - rollbackFailures.length,
      rollbackFailures,
      unverified: unverified || undefined,
    });
    const baseMessage = `Snapshot ${snapshotId} push failed: ${errorMessage(cause)}`;
    const rollbackMessage =
      rollbackFailures.length === 0
        ? ` Rolled back ${createdTransactionIds.length} created transactions.`
        : ` Created ${createdTransactionIds.length} transactions; rolled back ${createdTransactionIds.length - rollbackFailures.length}; ${rollbackFailures.length} could not be rolled back: ` +
          rollbackFailures
            .map((f) => `${f.transactionId} (${f.error})`)
            .join("; ") +
          ". Reconcile manually in your budget app.";
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: baseMessage + rollbackMessage + unverified,
      cause: new WriteStopped(
        baseMessage,
        stoppedAfter(
          mode,
          cleanupDeleted.length,
          rollbackFailures.length,
          unverified !== "",
        ),
        cause,
      ),
    });
  }

  return {
    groupsPosted,
    groupsSkipped: skippedRemoteAccountIds.size,
    groupsCleaned,
  };
}

/** Auth, rate-limit and other 4xx answers refuse a request before it runs,
 *  so nothing was posted and there's nothing to look up. */
function rejectedBeforeRunning(cause: unknown): boolean {
  return (
    cause instanceof BudgetApiError &&
    (cause.code === "auth" ||
      cause.code === "rate-limit" ||
      cause.code === "client")
  );
}

/** "1 old adjustment", "2 new adjustments". */
function adjustments(count: number, kind: "old" | "new"): string {
  return `${count} ${kind} adjustment${count === 1 ? "" : "s"}`;
}

/** What a snapshot push that stopped had changed, in counts. A resync
 *  again removes everything tagged with the snapshot, so it fixes any
 *  leftover; a create skips tagged accounts, so leftovers need a hand. */
function stoppedAfter(
  mode: PushSnapshotMode,
  deleted: number,
  notRolledBack: number,
  maybePosted: boolean,
): string {
  if (deleted === 0 && notRolledBack === 0 && !maybePosted)
    return "Nothing was changed.";
  return [
    deleted > 0 && `Deleted ${adjustments(deleted, "old")} for this snapshot.`,
    notRolledBack > 0 &&
      `${adjustments(notRolledBack, "new")} couldn't be removed.`,
    maybePosted && "The last adjustment may have been posted.",
    mode === "resync"
      ? "Sync the snapshot again to fix it."
      : "Check your budget app and remove any left over.",
  ]
    .filter(Boolean)
    .join(" ");
}

function asOfYear(date: Date): number {
  return date.getFullYear();
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
