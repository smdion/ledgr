import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type * as schema from "../schema";
import { countRows, queryRaw } from "../compat";
import { VERSION_TABLE_NAMES } from "./version-tables";
import { REBUILT_ON_RESTORE } from "./backup-transforms";

/** Versioned tables the backup lacks (it predates them) that hold rows now:
 *  a restore empties them, and synced history can't be fetched again. A
 *  table empty in the backup existed then, so it isn't listed. */
export async function tablesLostOnRestore(
  database: NodePgDatabase<typeof schema>,
  backupTableNames: Iterable<string>,
): Promise<{ tableName: string; currentRows: number }[]> {
  const present = new Set(backupTableNames);
  const lost: { tableName: string; currentRows: number }[] = [];
  for (const tableName of VERSION_TABLE_NAMES) {
    if (present.has(tableName)) continue;
    // Rebuilt by the restore from a table the backup does carry.
    const source = REBUILT_ON_RESTORE[tableName];
    if (source && present.has(source)) continue;
    // A close is rebuilt from the backup's closed years, but not the plan and pay recorded with it.
    const lostRows =
      tableName === "year_close_records" ? "WHERE record IS NOT NULL" : "";
    let currentRows = 0;
    try {
      const rows = await queryRaw<{ count: number | string }>(
        database,
        sql.raw(`SELECT COUNT(*) AS count FROM "${tableName}" ${lostRows}`),
      );
      currentRows = countRows(rows);
    } catch {
      continue; // table doesn't exist yet (migration pending)
    }
    if (currentRows > 0) lost.push({ tableName, currentRows });
  }
  return lost;
}
