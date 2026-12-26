/**
 * The Account Balances reading's inputs: the latest portfolio snapshot and its rows, the
 * tracked accounts and the people, as the Portfolio page's card reads them.
 */
import type { Db } from "@/lib/db";
import { portfolioReadingOf } from "@/lib/pure/net-worth/portfolio-reading";
import { listTrackedAccounts } from "@/server/data/account-names";
import { getAllPeople } from "@/server/data/people";
import type { Reads } from "@/server/data/request-scope";
import {
  getLastSnapshotRow,
  getSnapshotRows,
} from "@/server/data/snapshot-rows";

export async function portfolioReading(ctx: { db: Db; scope: Reads }) {
  const last = await getLastSnapshotRow(ctx.db);
  const latest = last && {
    snapshotDate: last.snapshotDate,
    rows: await getSnapshotRows(ctx.db, last.id),
  };
  const people = await ctx.scope.load(getAllPeople);
  return portfolioReadingOf(
    latest ?? null,
    await listTrackedAccounts(ctx.scope),
    new Map(people.map((p) => [p.id, p.name])),
  );
}
