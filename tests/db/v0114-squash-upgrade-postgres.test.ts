/**
 * The v0.11.4 squash on PostgreSQL, through the real migrator
 * (v0114-squash-cases.ts), and what its pre-upgrade backup is labelled.
 * Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL
 * job): it drops its schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { migratePostgresSchema } from "../../db-migrate";
import {
  SQUASHED_LINE_TIP,
  SQUASHED_PG,
} from "@/lib/db/migrate/squashed-lines";
import { squashCases } from "./v0114-squash-cases";

const REPO = process.cwd();
const FOLDER = "drizzle";

describe.skipIf(skipWithoutPostgres)(
  "the v0.11.4 squash (PostgreSQL)",
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string | undefined;

    const cleanUp = () => {
      process.chdir(REPO);
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
      dir = undefined;
    };
    const reset = async () => {
      cleanUp();
      await dropAllSchemas(client);
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-v0114-squash-pg-"));
      fs.cpSync(path.join(REPO, FOLDER), path.join(dir, FOLDER), {
        recursive: true,
      });
      for (const file of fs.readdirSync(testDb.backupDir))
        fs.unlinkSync(path.join(testDb.backupDir, file));
      process.chdir(dir);
    };

    beforeAll(async () => {
      testDb = pointAtTestDatabase("v0114-squash");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
    });
    afterAll(async () => {
      cleanUp();
      if (client) await dropAllSchemas(client);
      await client?.end();
      testDb?.restore();
    });

    const exec = async (sql: string) => void (await client.query(sql));
    squashCases({
      folder: FOLDER,
      migrationsTable: "drizzle.__drizzle_migrations",
      squashed: SQUASHED_PG,
      reset,
      exec,
      rows: async (sql) => (await client.query(sql)).rows,
      columns: async () => {
        const columns = new Map<string, string[]>();
        for (const { t, c } of (
          await client.query<{ t: string; c: string }>(
            "SELECT table_name AS t, column_name AS c FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position",
          )
        ).rows)
          columns.set(t, [...(columns.get(t) ?? []), c]);
        return columns;
      },
      indexes: async () =>
        (
          await client.query<{ n: string }>(
            "SELECT indexname AS n FROM pg_indexes WHERE schemaname = 'public'",
          )
        ).rows.map((r) => r.n),
      migrate: migratePostgresSchema,
      backups: () => fs.readdirSync(testDb.backupDir),
    });

    it("labels a v0.11.3 install's backup with v0.11.3's last tag, whatever the new tags change", async () => {
      await reset();
      const journalPath = path.join(FOLDER, "meta", "_journal.json");
      const shipped = fs.readFileSync(journalPath, "utf8");
      const journal = JSON.parse(shipped) as {
        entries: { idx: number; when: number; tag: string }[];
      };
      const [baseline, ...later] = journal.entries;
      fs.writeFileSync(
        journalPath,
        JSON.stringify({ ...journal, entries: [baseline] }),
      );
      await migratePostgresSchema();
      await exec(
        "INSERT INTO people (name, date_of_birth) VALUES ('Alex', '1980-06-15')",
      );
      await exec("DELETE FROM drizzle.__drizzle_migrations");
      for (const hash of Object.keys(SQUASHED_PG.line))
        await exec(
          `INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('${hash}', 1)`,
        );
      // Then a tag that changes no schema, whose shape the install matches.
      const meta = (n: number) =>
        path.join(
          FOLDER,
          "meta",
          `${String(n).padStart(4, "0")}_snapshot.json`,
        );
      fs.writeFileSync(
        path.join(FOLDER, "0001_invented.sql"),
        "UPDATE people SET name = 'Sam';",
      );
      fs.copyFileSync(meta(0), meta(1));
      const invented = { ...baseline!, idx: 1, tag: "0001_invented" };
      invented.when += 1;
      fs.writeFileSync(
        journalPath,
        JSON.stringify({ ...journal, entries: [baseline, invented] }),
      );
      expect(later.every((e) => e.idx > 0)).toBe(true);
      await migratePostgresSchema();
      const [file] = fs.readdirSync(testDb.backupDir);
      const backup = JSON.parse(
        fs.readFileSync(path.join(testDb.backupDir, file!), "utf8"),
      ) as { schemaVersion: string };
      expect(backup.schemaVersion).toBe(SQUASHED_LINE_TIP);
    });
  },
  120_000,
);
