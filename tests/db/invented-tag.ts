/**
 * A migration Ledgr never shipped, added after the last one in a scratch copy
 * of a migrations folder: the migrator's tests don't depend on what the
 * shipped tags do.
 */
import * as fs from "node:fs";
import * as path from "node:path";

export const INVENTED_TAG = "9999_invented";

export type SnapshotTable = { name: string; columns: Record<string, unknown> };

/** Adds `sql` as the journal's next tag. Its snapshot is the last one, edited
 *  by `change`. */
export function addInventedTag(
  folder: string,
  sql: string,
  change: (tables: Record<string, SnapshotTable>) => void = () => {},
  tag = INVENTED_TAG,
): string {
  const journalPath = path.join(folder, "meta", "_journal.json");
  const journal = JSON.parse(fs.readFileSync(journalPath, "utf8")) as {
    entries: { idx: number; when: number; tag: string }[];
  };
  const last = journal.entries.at(-1)!;
  const entry = { ...last, idx: last.idx + 1, when: last.when + 1, tag };
  journal.entries.push(entry);
  fs.writeFileSync(journalPath, JSON.stringify(journal));
  fs.writeFileSync(path.join(folder, `${tag}.sql`), sql);
  const snapshotPath = (idx: number) =>
    path.join(folder, "meta", `${String(idx).padStart(4, "0")}_snapshot.json`);
  const snapshot = JSON.parse(
    fs.readFileSync(snapshotPath(last.idx), "utf8"),
  ) as { tables: Record<string, SnapshotTable> };
  change(snapshot.tables);
  fs.writeFileSync(snapshotPath(entry.idx), JSON.stringify(snapshot));
  return tag;
}

/** Removes a column from a snapshot's table. */
export const withoutColumn =
  (table: string, column: string) =>
  (tables: Record<string, SnapshotTable>): void => {
    for (const t of Object.values(tables))
      if (t.name === table) delete t.columns[column];
  };

/** The column the invented tag drops in the converter tests. */
export const INVENTED_DROP = "avg_cost_per_share";

/** The invented tag as one that drops `holding_observations`' column. */
export function addInventedDrop(folder: string): string {
  return addInventedTag(
    folder,
    `ALTER TABLE "holding_observations" DROP COLUMN "${INVENTED_DROP}";`,
    withoutColumn("holding_observations", INVENTED_DROP),
  );
}
