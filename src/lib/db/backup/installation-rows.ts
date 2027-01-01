/** What a restore or import keeps from today, so it never changes who can sign in
 *  (RULES § Security 6): the Authentik group names. `local_admins` isn't in a backup at all. */
import { sql } from "drizzle-orm";
import { queryRaw } from "../compat";
import type { BackupDialect } from "./backup-dialect";
import { rowsInSourceForm } from "./restored-values";
import { isAccessSettingKey } from "@/lib/config/roles";

type Row = Record<string, unknown>;
type Tables = Record<string, unknown[]>;

const rowsOf = (rows: unknown): Row[] =>
  Array.isArray(rows)
    ? rows.filter((r): r is Row => typeof r === "object" && r !== null)
    : [];

/** The backup's settings with today's access settings in place of its own, each on a fresh id
 *  past the backup's (ids name nothing else). */
function withTodayAccess(backup: Row[], today: Row[]): Row[] {
  const rest = backup.filter((r) => !isAccessSettingKey(r.key));
  const top = Math.max(0, ...rest.map((r) => Number(r.id) || 0));
  const kept = today.filter((r) => isAccessSettingKey(r.key));
  return [...rest, ...kept.map((r, i) => ({ ...r, id: top + i + 1 }))];
}

/** The backup's tables as a restore or import writes them. */
export async function withInstallationRows(
  database: Parameters<typeof queryRaw>[0],
  tables: Tables,
  from: { sourceDialect: BackupDialect },
): Promise<Tables> {
  const read = await queryRaw(database, sql`SELECT * FROM "app_settings"`);
  const rows: Row[] = JSON.parse(JSON.stringify(read));
  // Today's rows in the form the backup's rows have: its dialect's rule writes both.
  const today = await rowsInSourceForm(
    database,
    "app_settings",
    rows,
    from.sourceDialect,
  );
  return {
    ...tables,
    app_settings: withTodayAccess(rowsOf(tables.app_settings), today),
  };
}
