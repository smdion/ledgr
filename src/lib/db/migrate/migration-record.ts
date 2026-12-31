/** The migrations a database has recorded: one row for each, holding its SQL file's sha256.
 *  The migrator and the export script read them here. */
import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { PgClient } from "./converter-pg";
import { isRow } from "./converter-rows";

type SqliteReader = {
  prepare: (sql: string) => { get: () => unknown; all: () => unknown[] };
};

export function fileHash(
  crypto: typeof import("crypto"),
  filePath: string,
): string | null {
  const p = path.resolve(filePath);
  if (!fs.existsSync(p)) return null;
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(p, "utf-8"))
    .digest("hex");
}

const hashesOf = (rows: readonly unknown[]) =>
  new Set(rows.filter(isRow).map((row) => String(row["hash"])));

export async function pgRecordedHashes(client: PgClient): Promise<Set<string>> {
  const { rows } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations') AS exists`,
  );
  if (!rows[0]?.["exists"]) return new Set();
  const recorded = await client.query(
    "SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id",
  );
  return hashesOf(recorded.rows);
}

export function sqliteRecordedHashes(sqlite: SqliteReader): Set<string> {
  const exists = sqlite
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'",
    )
    .get();
  if (!exists) return new Set();
  return hashesOf(
    sqlite
      .prepare("SELECT hash FROM __drizzle_migrations ORDER BY rowid")
      .all(),
  );
}

/** Whether a database has recorded exactly the migrations in `migrationsFolder`: none is
 *  pending, and no newer Ledgr has added one. */
export function isAtJournal(
  migrationsFolder: string,
  recorded: ReadonlySet<string>,
): boolean {
  const journal: { entries: { tag: string }[] } = JSON.parse(
    fs.readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf-8"),
  );
  const own = journal.entries.map(({ tag }) =>
    fileHash(crypto, `${migrationsFolder}/${tag}.sql`),
  );
  return (
    own.length === recorded.size &&
    own.every((hash) => hash !== null && recorded.has(hash))
  );
}
