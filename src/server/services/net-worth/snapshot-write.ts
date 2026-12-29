import type { Db, DbOrTx } from "@/lib/db";
import type {
  AccountCategory,
  ParentCategory,
} from "@/lib/config/account-types";
import type { PortfolioTaxType } from "@/lib/config/enum-values";
import { eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import { userMessageFor } from "@/lib/budget-api/errors";
import { getPreviousRows } from "@/server/data/snapshot-rows";
import { pullSnapshotBalances } from "@/server/services/net-worth/snapshot-pull";
import {
  refreshSnapshotYearDerivatives,
  pushSnapshotIfConfigured,
} from "@/server/services/net-worth/snapshot-derivatives";
import {
  buildPrevInactiveKeys,
  resolveAccountActiveStatus,
  resolveSnapshotParentCategory,
  resolveSnapshotAccountAmounts,
  takesLinkedBalances,
} from "@/lib/pure/accounts/portfolio";
import { categoryForNewAccount } from "@/server/services/household/category-for-new-account";
import { linkNewAccounts } from "@/server/services/performance/track-new-accounts";

type NewSnapshot = {
  snapshotDate: string;
  notes?: string | null;
  accounts: {
    institution: string;
    taxType: PortfolioTaxType;
    accountType: AccountCategory;
    subType?: string | null;
    label?: string | null;
    parentCategory?: ParentCategory;
    amount: string;
    ownerPersonId: number | null;
    performanceAccountId?: number | null;
    /** The row names an account: link the tracked one, or add it (`linkNewAccounts`). */
    newAccount?: boolean;
    /** Whether an added account was opened in the snapshot's year; absent when nobody was asked. */
    openedThatYear?: boolean;
  }[];
};

/** Stores a snapshot, its account rows and the year figures they set, inside the caller's
 *  transaction. Nothing goes to the budget app: `createPortfolioSnapshot` does that after. */
export async function insertPortfolioSnapshot(
  tx: DbOrTx,
  input: NewSnapshot,
  today: string,
): Promise<typeof schema.portfolioSnapshots.$inferSelect> {
  // Read before the insert, so the snapshot never follows itself.
  const previousRows = await getPreviousRows(tx, input.snapshotDate);
  const rows = await tx
    .insert(schema.portfolioSnapshots)
    .values({
      snapshotDate: input.snapshotDate,
      notes: input.notes ?? null,
    })
    .returning();
  const snap = rows[0]!;
  const accounts = await linkNewAccounts(tx, input.accounts);

  // perfId → parentCategory (synced from the master) and the set of open
  // masters, resolved once for both the account insert and the ending
  // balances, so the snapshot has one view of its accounts.
  const perfIds = accounts
    .map((a) => a.performanceAccountId)
    .filter((id): id is number => id != null);
  const perfCatMap = new Map<number, string>();
  const activeMasterIds = new Set<number>();
  if (perfIds.length > 0) {
    const perfRows = await tx
      .select({
        id: schema.performanceAccounts.id,
        parentCategory: schema.performanceAccounts.parentCategory,
        isActive: schema.performanceAccounts.isActive,
      })
      .from(schema.performanceAccounts)
      .where(inArray(schema.performanceAccounts.id, perfIds));
    for (const p of perfRows) {
      perfCatMap.set(p.id, p.parentCategory);
      if (p.isActive) activeMasterIds.add(p.id);
    }
  }
  // A closed master's account keeps its row with a zeroed balance (see
  // resolveSnapshotAccountAmounts: omitting it breaks period conservation).
  const resolvedAccounts = resolveSnapshotAccountAmounts(
    accounts,
    activeMasterIds,
  );

  if (resolvedAccounts.length > 0) {
    // Carry forward isActive from the previous matching accounts
    const prevInactiveKeys = buildPrevInactiveKeys(previousRows);

    await tx.insert(schema.portfolioAccounts).values(
      resolvedAccounts.map((a) => ({
        snapshotId: snap.id,
        institution: a.institution,
        taxType: a.taxType,
        accountType: a.accountType,
        subType: a.subType ?? null,
        label: a.label ?? null,
        parentCategory: categoryForNewAccount(
          a.accountType,
          resolveSnapshotParentCategory(a, perfCatMap, previousRows),
        ),
        amount: a.amount,
        ownerPersonId: a.ownerPersonId,
        performanceAccountId: a.performanceAccountId ?? null,
        isActive: resolveAccountActiveStatus(
          {
            performanceAccountId: a.performanceAccountId ?? null,
            taxType: a.taxType,
            subType: a.subType ?? null,
            ownerPersonId: a.ownerPersonId ?? null,
          },
          prevInactiveKeys,
        ),
      })),
    );
  }

  // Year records, ending balances + annual rollups, shared with
  // the latest-snapshot balance edit (RULES § How Ledgr calculates 1), from
  // the same `resolvedAccounts` as the insert.
  await refreshSnapshotYearDerivatives(
    tx,
    input.snapshotDate,
    resolvedAccounts.map((a) => ({
      performanceAccountId: a.performanceAccountId ?? null,
      amount: a.amount,
      openedThatYear: a.openedThatYear,
    })),
    today,
  );

  return snap;
}

export async function createPortfolioSnapshot(
  ctx: { db: Db; scope: { today: string } },
  input: NewSnapshot,
) {
  // A friendly message for a date already taken; the catch below covers a race.
  const existingForDate = await ctx.db
    .select({ id: schema.portfolioSnapshots.id })
    .from(schema.portfolioSnapshots)
    .where(eq(schema.portfolioSnapshots.snapshotDate, input.snapshotDate))
    .limit(1);
  if (existingForDate.length > 0) {
    throw new TRPCError({
      code: "CONFLICT",
      message: `A snapshot already exists for ${input.snapshotDate}. Edit that one, or pick another date.`,
    });
  }

  // One transaction. The budget API push happens after (external side effect, not
  // rollback-able).
  const snapshot = await ctx.db
    .transaction((tx) => insertPortfolioSnapshot(tx, input, ctx.scope.today))
    .catch((e: unknown) => {
      // Another save took the date after the check above.
      const code =
        e && typeof e === "object" && "code" in e
          ? (e as { code?: string }).code
          : undefined;
      const msg = e instanceof Error ? e.message : "";
      if (code === "23505" || /UNIQUE constraint failed/i.test(msg)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A snapshot already exists for ${input.snapshotDate}. Edit that one, or pick another date.`,
        });
      }
      throw e;
    });

  // A snapshot that takes linked balances pulls first, then pushes.
  if (!takesLinkedBalances(input.snapshotDate, ctx.scope.today))
    return {
      ...snapshot,
      apiSyncResult: { pushed: false, accountsPushed: 0 },
      apiPullResult: { pulled: 0 },
    };
  let apiPullResult: { pulled: number; error?: string };
  try {
    apiPullResult = await pullSnapshotBalances(
      ctx.db,
      snapshot,
      ctx.scope.today,
    );
  } catch (e) {
    apiPullResult = {
      pulled: 0,
      error:
        userMessageFor(e) ?? (e instanceof Error ? e.message : "Unknown error"),
    };
  }
  const apiSyncResult = await pushSnapshotIfConfigured(ctx.db, {
    snapshotId: snapshot.id,
    snapshotDate: input.snapshotDate,
    mode: "create",
    asOfDate: new Date(), // after the fetch
  });
  return { ...snapshot, apiSyncResult, apiPullResult };
}
