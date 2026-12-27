/** A snapshot's accounts as budget-app mappings link them: each owner's part
 *  of an account on its own. The preview shows these parts; the push sends them. */
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";
import type { LocalAccount } from "@/lib/utils/mapped-accounts";
import { toNumber } from "@/lib/utils/numbers";
import { listPerformanceAccounts } from "@/server/data/account-names";
import { getAllPeople } from "@/server/data/people";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import type { DbOrTx } from "@/lib/db";

export type PortfolioPart = LocalAccount & {
  performanceAccountId: number;
  ownerPersonId: number | null;
};

/** Whether a snapshot row belongs to the part. */
export function isInPart(
  row: { performanceAccountId: number | null; ownerPersonId: number | null },
  part: PortfolioPart,
): boolean {
  return (
    row.performanceAccountId === part.performanceAccountId &&
    row.ownerPersonId === part.ownerPersonId
  );
}

/** One part per (performance account, owner), in the snapshot's row order;
 *  a row linked to no performance account is in none. */
export async function loadPortfolioParts(
  db: DbOrTx,
  snapshotId: number,
): Promise<PortfolioPart[]> {
  const rows = await getSnapshotRows(db, snapshotId);
  const people = await getAllPeople(db);
  const accounts = await listPerformanceAccounts(db);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const accountById = new Map(accounts.map((p) => [p.id, p]));

  const parts: PortfolioPart[] = [];
  for (const row of rows) {
    const { performanceAccountId, ownerPersonId } = row;
    if (performanceAccountId == null) continue;
    const part = parts.find((p) => isInPart(row, p));
    if (part) {
      part.balance += toNumber(row.amount);
      continue;
    }
    const account = accountById.get(performanceAccountId);
    const name = (a: typeof account) =>
      portfolioAccountLabel(row, a, ownerPersonId, names);
    const label = name(account);
    const formerLabel = name(account && { ...account, label: null });
    parts.push({
      localId: `performance:${performanceAccountId}`,
      performanceAccountId,
      ownerPersonId,
      label,
      ...(formerLabel !== label && { formerLabel }),
      balance: toNumber(row.amount),
    });
  }
  return parts;
}
