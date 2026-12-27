import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import { userMessageFor } from "@/lib/budget-api/errors";
import { isPullMapping } from "@/lib/pure/sync/account-mapping";
import { pulledShares, unclearPulls } from "@/lib/pure/sync/pulled-shares";
import { roundToCents, safeDivide, toDecimalColumn } from "@/lib/utils/math";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import { refreshSnapshotYearDerivatives } from "@/server/services/net-worth/snapshot-derivatives";
import {
  isInPart,
  loadPortfolioParts,
} from "@/server/services/sync/portfolio-parts";

type SnapshotPullResult = {
  pulled: number;
  /** Links Ledgr took no balance from, by name. */
  unclear?: string[];
  error?: string;
};

/** Writes the budget app's balances over a new snapshot's linked parts, for stored links that
 *  pull. Never throws, as the snapshot is already saved: the caller shows `error`. */
export async function pullSnapshotIfConfigured(
  db: Db,
  snapshot: { id: number; snapshotDate: string },
): Promise<SnapshotPullResult> {
  let result: SnapshotPullResult;
  try {
    result = await pullSnapshotBalances(db, snapshot);
  } catch (e) {
    result = {
      pulled: 0,
      error:
        userMessageFor(e) ?? (e instanceof Error ? e.message : "Unknown error"),
    };
  }
  return result;
}

async function pullSnapshotBalances(
  db: Db,
  snapshot: { id: number; snapshotDate: string },
): Promise<SnapshotPullResult> {
  const { getActiveBudgetApi, getApiConnection } =
    await import("@/lib/budget-api");
  const { getApiAccountBalanceMap } =
    await import("@/server/services/sync/api-balance-resolution");
  const active = await getActiveBudgetApi(db);
  if (active === "none") return { pulled: 0 };
  const conn = await getApiConnection(db, active);
  const mappings = (conn?.accountMappings ?? []).filter(
    (m) => m.performanceAccountId != null,
  );
  if (!mappings.some(isPullMapping)) return { pulled: 0 };
  // With no cached balances nothing is written, and unclear links are still named.
  const balances =
    (await getApiAccountBalanceMap(db, active)) ?? new Map<string, number>();

  // Pulled amounts and the year's derivatives are refreshed together in one
  // transaction, so Performance and Net Worth agree about this save.
  return db.transaction(async (tx) => {
    const rows = await getSnapshotRows(tx, snapshot.id);
    const parts = await loadPortfolioParts(tx, snapshot.id);
    const shares = pulledShares(mappings, parts, balances);
    for (const [part, share] of shares) {
      const held = rows.filter((row) => isInPart(row, part));
      const ratio = safeDivide(share, part.balance);
      for (const row of held) {
        const amount = held.length === 1 ? share : Number(row.amount) * ratio;
        await tx
          .update(schema.portfolioAccounts)
          .set({
            amount: toDecimalColumn(
              roundToCents(amount),
              "a balance from the budget app",
            ),
          })
          .where(eq(schema.portfolioAccounts.id, row.id));
      }
    }
    if (shares.size > 0)
      await refreshSnapshotYearDerivatives(
        tx,
        snapshot.snapshotDate,
        await getSnapshotRows(tx, snapshot.id),
      );
    return { pulled: shares.size, unclear: unclearPulls(mappings, parts) };
  });
}
