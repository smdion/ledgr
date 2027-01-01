/**
 * A database as v0.12.8, the bridge, leaves it, for the made-up
 * dual-income-family household. Everything comes from the release's tag and is
 * frozen: on SQLite the file that release's own migrator and demo seed wrote
 * (tests/fixtures/bridge/v0.12.8-sqlite.db.gz); on PostgreSQL the release's
 * migrations (v0.12.8-postgres.sql.gz), then the rows of the backup it wrote
 * on PostgreSQL (tests/fixtures/frozen-backups/v0.12.8-postgres.json.gz).
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { gunzipSync } from "node:zlib";
import type pg from "pg";
import type { BackupData } from "@/lib/db/backup/backup-writer";
import { VERSION_TABLES } from "@/lib/db/backup/version-tables";
import { BRIDGE_PG } from "@/lib/db/migrate/bridge-line";

const FIXTURES = path.resolve("tests/fixtures");
const unzipped = (file: string) =>
  gunzipSync(fs.readFileSync(path.join(FIXTURES, file)));

/** The SQLite database file. */
export const bridgeSqliteFile = (): Buffer =>
  unzipped("bridge/v0.12.8-sqlite.db.gz");

const statements = (sql: string) =>
  sql
    .split("--> statement-breakpoint")
    .map((s) => s.trim())
    .filter(Boolean);

/** When v0.12.8's last migration was generated: Drizzle's own check reads the newest. */
const MARK_MADE_AT = 1798729254345;

/** Builds the PostgreSQL database in an empty one. */
export async function buildBridgePostgres(client: pg.Client): Promise<void> {
  const sql = unzipped("bridge/v0.12.8-postgres.sql.gz").toString("utf8");
  const { tables } = JSON.parse(
    unzipped("frozen-backups/v0.12.8-postgres.json.gz").toString("utf8"),
  ) as BackupData;
  for (const stmt of statements(sql)) await client.query(stmt);
  await client.query("CREATE SCHEMA drizzle");
  await client.query(
    "CREATE TABLE drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)",
  );
  for (const hash of BRIDGE_PG)
    await client.query(
      "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
      [hash, MARK_MADE_AT],
    );
  // The migrations' own profiles and settings; the backup holds the household's.
  await client.query(
    "TRUNCATE app_settings, salary_profiles, contribution_profiles RESTART IDENTITY CASCADE",
  );
  const byTier = [...VERSION_TABLES].sort((a, b) => a.tier - b.tier);
  for (const { name } of byTier)
    await client.query(
      `INSERT INTO "${name}" SELECT * FROM jsonb_populate_recordset(NULL::"${name}", $1::jsonb)`,
      [JSON.stringify(tables[name] ?? [])],
    );
}
