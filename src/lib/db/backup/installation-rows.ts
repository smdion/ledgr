/** What a restore or import keeps from today, so it never changes who can sign in
 *  (RULES § Security 6): the Authentik group names. `local_admins` isn't in a backup at all. */
import { sql } from "drizzle-orm";
import { queryRaw } from "../compat";
import type { BackupDialect } from "./backup-dialect";
import { rowsInSourceForm } from "./restored-values";
import { CHAT_SETTINGS_PREFIX } from "@/lib/constants/settings-keys";
import { isAccessSettingKey } from "@/lib/config/permissions";

type Row = Record<string, unknown>;
type Tables = Record<string, unknown[]>;

const rowsOf = (rows: unknown): Row[] =>
  Array.isArray(rows)
    ? rows.filter((r): r is Row => typeof r === "object" && r !== null)
    : [];

/** A connection's columns that name the household's own rows or follow its history. */
const LINK_COLUMNS = [
  "account_mappings",
  "linked_profile_id",
  "linked_column_index",
  "skipped_category_ids",
  "last_synced_at",
] as const;

/** Today's connections with the file's links (none where the file lacks the connection):
 *  today's links name rows the import replaces. */
function withFileLinks(today: Row[], file: Row[]): Row[] {
  return today.map((row) => {
    const theirs = file.find((r) => r.service === row.service);
    const links = LINK_COLUMNS.map((c) => [c, theirs?.[c] ?? null]);
    return { ...row, ...Object.fromEntries(links) };
  });
}

/** The backup's settings with today's `isKept` rows in place of its own, each on a fresh id
 *  past the backup's (ids name nothing else). */
function withTodaySettings(
  backup: Row[],
  today: Row[],
  isKept: (key: unknown) => boolean,
): Row[] {
  const rest = backup.filter((r) => !isKept(r.key));
  const top = Math.max(0, ...rest.map((r) => Number(r.id) || 0));
  const kept = today.filter((r) => isKept(r.key));
  return [...rest, ...kept.map((r, i) => ({ ...r, id: top + i + 1 }))];
}

const isChatSettingKey = (key: unknown) =>
  typeof key === "string" && key.startsWith(CHAT_SETTINGS_PREFIX);

/** The backup's tables as a restore or import writes them. `householdOnly` marks an
 *  older file someone who wasn't an admin exported: it holds no credentials and no chat
 *  settings, so today's stay too. Delete that case when only backups from the bridge or newer open. */
export async function withInstallationRows(
  database: Parameters<typeof queryRaw>[0],
  tables: Tables,
  from: { sourceDialect: BackupDialect; householdOnly?: boolean },
): Promise<Tables> {
  // Today's rows in the form the backup's rows have: its dialect's rule writes both.
  const today = async (name: string) => {
    const read = await queryRaw(database, sql.raw(`SELECT * FROM "${name}"`));
    const rows: Row[] = JSON.parse(JSON.stringify(read));
    return rowsInSourceForm(database, name, rows, from.sourceDialect);
  };
  const isKept = (key: unknown) =>
    isAccessSettingKey(key) || (!!from.householdOnly && isChatSettingKey(key));
  const kept: Tables = {
    app_settings: withTodaySettings(
      rowsOf(tables.app_settings),
      await today("app_settings"),
      isKept,
    ),
  };
  if (from.householdOnly)
    kept.api_connections = withFileLinks(
      await today("api_connections"),
      rowsOf(tables.api_connections),
    );
  return { ...tables, ...kept };
}
