/** The rows a restore or import writes to the tables of access and credentials:
 *  `version` manages household data, not access (RULES § Permission & Security
 *  Gates, rule 4): a non-admin keeps today's, and today's links where they hold. */
import { sql } from "drizzle-orm";
import { queryRaw } from "../compat";
import { VERSION_TABLES } from "./version-tables";
import type { BackupDialect } from "./backup-dialect";
import { rowsInSourceForm } from "./restored-values";
import {
  CHAT_SETTINGS_PREFIX,
  SK_ONBOARDING_COMPLETED,
} from "@/lib/constants/settings-keys";
import { onboardingClosesGate } from "../onboarding-gate";
import {
  MATCHED_LINK_COLUMNS,
  matchedLinks,
  targetRows,
  type TargetRows,
} from "./connection-links";
import { isAccessSettingKey, readGroupMapping } from "@/lib/config/permissions";
import { parsedJson } from "../migrate/converter-rows";

type Row = Record<string, unknown>;

/** Each installation table's columns, every one on exactly one list: kept from
 *  today (`key` matches a today row to the backup's), matched (today's where they
 *  name the same restored row: connection-links.ts), or taken from the backup. */
type ColumnLists = Readonly<
  Record<
    string,
    Readonly<{
      key: string;
      kept: readonly string[];
      matched: readonly string[];
      fromBackup: readonly string[];
    }>
  >
>;

export const INSTALLATION_COLUMNS: ColumnLists = {
  api_connections: {
    key: "service",
    kept: ["id", "service", "config", "server_knowledge"],
    matched: MATCHED_LINK_COLUMNS,
    fromBackup: [
      // The budget service's own category ids: no restored row to match.
      "skipped_category_ids",
      // SimpleFIN's next fetch starts here: it follows the restored history.
      "last_synced_at",
    ],
  },
};

/** A setting only an admin changes: access, or the chat's (usage included).
 *  A restore keeps today's for a non-admin; their export leaves it out. */
function isAdminSettingKey(key: unknown): boolean {
  const chat = typeof key === "string" && key.startsWith(CHAT_SETTINGS_PREFIX);
  return chat || isAccessSettingKey(key);
}

const rowsOf = (rows: unknown): Row[] =>
  Array.isArray(rows)
    ? rows.filter((r): r is Row => typeof r === "object" && r !== null)
    : [];

/** Today's rows, each with its matched links and the backup's `fromBackup`
 *  columns for its key (null when the backup has no such row; today's when it
 *  has no such table). Only an admin adds a connection the backup alone has. */
function withBackupColumns(
  today: Row[],
  backup: unknown,
  { key, fromBackup }: ColumnLists[string],
  targets: { today: TargetRows; restored: TargetRows },
): Row[] {
  const rows = rowsOf(backup);
  return today.map((row) => {
    const theirs = rows.find((b) => b[key] === row[key]);
    const from = backup === undefined ? row : theirs;
    const taken = fromBackup.map((c) => [c, from?.[c] ?? null]);
    const links = matchedLinks(row, theirs, targets.today, targets.restored);
    return { ...row, ...links, ...Object.fromEntries(taken) };
  });
}

/** Who restores, and whether naming a group the Admin group leaves them able to sign in
 *  as an admin (adminGroupRisk). */
export type RestoreCaller = {
  asAdmin: boolean;
  mayNameAdminGroup: (group: string) => boolean;
  user: string;
};

/** Who restores; whether the backup is a household-only export (no logins,
 *  access or chat settings, credentials); the dialect its rows' form is (a backup that
 *  names none: this install's, installBackupDialect). */
type RestoreScope = Omit<RestoreCaller, "user"> & {
  householdOnly?: boolean;
  sourceDialect: BackupDialect;
};

/** The tables a restore or import writes, and the backup's Admin group when the Authentik
 *  group names weren't taken from it (null: they were, or the caller isn't an admin). */
export type RestoredTables = {
  tables: Record<string, unknown[]>;
  refusedAdminGroup: string | null;
};

/** The backup's Admin group, when it isn't today's and the caller can't name it. Both lists
 *  are in the backup's form, where a SQLite source holds a name as JSON text. */
function refusedAdminGroup(
  today: Row[],
  backup: Row[],
  by: RestoreScope,
): string | null {
  const named = (value: unknown) => {
    if (by.sourceDialect !== "sqlite") return value;
    const parsed = parsedJson(value);
    // Text that isn't JSON is a name an older import stored unquoted.
    return parsed === undefined ? value : parsed;
  };
  const adminGroupIn = (rows: Row[]) =>
    readGroupMapping(
      rows.map((r) => ({ key: String(r.key), value: named(r.value) })),
    ).adminGroup;
  const theirs = adminGroupIn(backup);
  return theirs === adminGroupIn(today) || by.mayNameAdminGroup(theirs)
    ? null
    : theirs;
}

/** A settings row's onboarding flag; jsonb as read: parsed (PostgreSQL) or
 *  JSON text (SQLite). */
function onboardingFlagIn(settings: Row[]): boolean | null {
  const value = settings.find((r) => r.key === SK_ONBOARDING_COMPLETED)?.value;
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

/** Today's onboarding answer as a flag row, when the backup's rows would lose it; else null.
 *  True: the first-admin gate is closed today (a true flag isn't replaced by the backup's
 *  people). False: kept, since configured Authentik closes it and no flag would not. */
async function keptOnboardingFlag(
  settings: Row[],
  tables: Record<string, unknown[]>,
  today: (name: string) => Promise<Row[]>,
  sourceDialect: RestoreScope["sourceDialect"],
): Promise<Row | null> {
  const flag = onboardingFlagIn(settings);
  const people = flag === null && (await today("people")).length > 0;
  const closed = onboardingClosesGate(flag, people);
  if (flag === null && !closed) return null;
  const theirFlag = onboardingFlagIn(rowsOf(tables["app_settings"]));
  const theirPeople = flag !== true && rowsOf(tables["people"]).length > 0;
  if (onboardingClosesGate(theirFlag, theirPeople)) return null;
  // The backup's form: JSON text for a SQLite source, parsed for PostgreSQL's.
  const asText = sourceDialect === "sqlite";
  return {
    key: SK_ONBOARDING_COMPLETED,
    value: asText ? String(closed) : closed,
  };
}

/** The backup's settings with today's `kept` rows in place of theirs by key,
 *  each kept row on a fresh id past the backup's (ids name nothing else). */
function withTodaySettings(backup: Row[], kept: Row[]): Row[] {
  const keys = new Set(kept.map((r) => r.key));
  const rest = backup.filter((r) => !keys.has(r.key));
  const top = Math.max(0, ...rest.map((r) => Number(r["id"]) || 0));
  return [...rest, ...kept.map((r, i) => ({ ...r, id: top + i + 1 }))];
}

/** Today's rows of `name` in the form the backup's rows have: they merge
 *  with the backup's and are written by its dialect's rule. */
async function todayRows(
  database: Parameters<typeof queryRaw>[0],
  name: string,
  sourceDialect: RestoreScope["sourceDialect"],
): Promise<Row[]> {
  const read = await queryRaw(database, sql.raw(`SELECT * FROM "${name}"`));
  const rows: Row[] = JSON.parse(JSON.stringify(read));
  return rowsInSourceForm(database, name, rows, sourceDialect);
}

/** The backup's tables as a restore or import writes them: whole for an admin's full backup
 *  (but for group names that could lock them out), else with today's access, chat and
 *  credentials; always today's local admins when it has none, and a finished onboarding. */
export async function withInstallationRows(
  database: Parameters<typeof queryRaw>[0],
  tables: Record<string, unknown[]>,
  by: RestoreScope,
  lists: ColumnLists = INSTALLATION_COLUMNS, // a test passes its own
): Promise<RestoredTables> {
  const keepAccess = !by.asAdmin || by.householdOnly === true;
  const today = (name: string) => todayRows(database, name, by.sourceDialect);
  const out = { ...tables };
  for (const { name, scope } of VERSION_TABLES) {
    if (scope === "logins" && (keepAccess || rowsOf(tables[name]).length === 0))
      out[name] = await today(name);
    if (scope !== "installation" || !keepAccess) continue;
    const columns = lists[name];
    if (!columns) throw new Error(`${name}: no installation columns listed`);
    const targets = {
      today: await targetRows(today),
      restored: await targetRows(async (t) => rowsOf(tables[t])),
    };
    out[name] = withBackupColumns(
      await today(name),
      tables[name],
      columns,
      targets,
    );
  }
  const settings = await today("app_settings");
  const theirSettings = rowsOf(tables["app_settings"]);
  const refused = keepAccess
    ? null
    : refusedAdminGroup(settings, theirSettings, by);
  const isKept = (r: Row) =>
    (keepAccess && isAdminSettingKey(r.key)) ||
    (refused !== null && isAccessSettingKey(r.key));
  const kept = settings.filter(isKept);
  // A gate onboarding closes today stays closed for every caller, the CLI
  // included, which settles no gate: it never reopens through a backup.
  const onboarding = await keptOnboardingFlag(
    settings,
    tables,
    today,
    by.sourceDialect,
  );
  if (onboarding) kept.push(onboarding);
  out["app_settings"] = withTodaySettings(
    theirSettings.filter((r) => !isKept(r)),
    kept,
  );
  return { tables: out, refusedAdminGroup: refused };
}

/** An export for someone who isn't an admin: no logins, access or chat settings,
 *  and each installation table only its `key`, matched and `fromBackup` columns. */
export function householdOnlyTables(
  tables: Record<string, unknown[]>,
): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const { name, scope } of VERSION_TABLES) {
    if (!(name in tables) || scope === "logins") continue;
    if (scope === "household") {
      out[name] = tables[name]!;
      continue;
    }
    const columns = INSTALLATION_COLUMNS[name];
    if (!columns) throw new Error(`${name}: no installation columns listed`);
    const shown = [columns.key, ...columns.matched, ...columns.fromBackup];
    out[name] = rowsOf(tables[name]).map((row) =>
      Object.fromEntries(shown.map((c) => [c, row[c]])),
    );
  }
  out["app_settings"] = householdSettings(tables["app_settings"]);
  return out;
}

/** The settings rows without access or chat settings: what a non-admin's
 *  export holds and their version preview shows. */
function householdSettings(rows: unknown): Row[] {
  return rowsOf(rows).filter((r) => !isAdminSettingKey(r.key));
}

/** A version preview's rows of one table: someone who isn't an admin sees no
 *  access or chat setting, as their export holds none. */
export function previewedRows(
  name: string,
  rows: unknown,
  by: { asAdmin: boolean },
): Row[] {
  return by.asAdmin || name !== "app_settings"
    ? rowsOf(rows)
    : householdSettings(rows);
}
