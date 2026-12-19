/**
 * A converter's refusal in the real PostgreSQL migrator (runPostgres, in
 * this process so the registry can hold invented converters): the tag's
 * earlier converter and every pending tag roll back, nothing is recorded,
 * and the message names ids, never a value; a converter asking for a
 * missing ENCRYPTION_KEY refuses the same way. A hand-added column never
 * makes the replay skip a change (PostgreSQL has no table recreate), and a
 * dropped migration table replays as a cleared journal; a pre-upgrade
 * backup keeps each date's day east of UTC. Only when
 * TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL job): it
 * drops its schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import pg from "pg";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import type { DataConverter } from "@/lib/db/migrate/migration-converters";
import { MigrationRefusal } from "@/lib/db/migrate/converter-refusal";
import { encrypts, refuses, renames } from "./converter-list-cases";
import { addInventedDrop, INVENTED_DROP, INVENTED_TAG } from "./invented-tag";

const hook = vi.hoisted(() => ({
  converters: {} as Record<string, DataConverter | DataConverter[]>,
}));
vi.mock("@/lib/db/migrate/migration-converters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  MIGRATION_CONVERTERS: hook.converters,
}));

import { migratePostgresSchema, runPostgres } from "../../db-migrate";

const REPO = process.cwd();
const TAG = INVENTED_TAG;
const SECRET = "invented-secret-value";

describe.skipIf(skipWithoutPostgres)(
  "a refusal in the real migrator (PostgreSQL)",
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-refusal");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-refusal-pg-"));
      fs.cpSync(path.join(REPO, "drizzle"), path.join(dir, "drizzle"), {
        recursive: true,
      });
      addInventedDrop(path.join(dir, "drizzle"));
      for (const data of ["tax-data", "reference-data"])
        fs.symlinkSync(path.join(REPO, data), path.join(dir, data));
      process.chdir(dir);
    });
    afterAll(async () => {
      process.chdir(REPO);
      if (client) await dropAllSchemas(client);
      await client?.end();
      testDb?.restore();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    });

    const journalPath = () =>
      path.join(dir, "drizzle", "meta", "_journal.json");

    const state = async () => ({
      settings: (
        await client.query(
          "SELECT key, value FROM app_settings WHERE key <> 'pre_upgrade_backup' ORDER BY key",
        )
      ).rows,
      recorded: (
        await client.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations",
        )
      ).rows[0]!.n,
      cols: (
        await client.query<{ name: string }>(
          "SELECT column_name AS name FROM information_schema.columns WHERE table_name = 'holding_observations'",
        )
      ).rows.map((r) => r.name),
    });

    /** An empty database migrated to just before the invented tag (the
     *  schema step alone: the reference data is written for the newest
     *  schema), holding invented settings; the tag is then pending.
     *  Returns the number of tags it recorded. */
    async function installBehind(): Promise<number> {
      await dropAllSchemas(client);
      const shipped = fs.readFileSync(journalPath(), "utf8");
      const journal = JSON.parse(shipped) as { entries: { tag: string }[] };
      journal.entries.splice(journal.entries.findIndex((e) => e.tag === TAG));
      fs.writeFileSync(journalPath(), JSON.stringify(journal, null, 2));
      await migratePostgresSchema();
      await client.query(
        "INSERT INTO app_settings (key, value) VALUES ('invented_a', $1::jsonb), ('retired_b', $1::jsonb)",
        [JSON.stringify(SECRET)],
      );
      fs.writeFileSync(journalPath(), shipped);
      return journal.entries.length;
    }

    it("a replay over a hand-added column makes the tag's change and keeps the column", async () => {
      const applied = await installBehind();
      await client.query(
        "ALTER TABLE holding_observations ADD COLUMN hand_col text",
      );
      // Two rows, as the journal has, the second not one of its own.
      await client.query(
        "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ('an-edited-tag', 1)",
      );
      await runPostgres();
      const after = await state();
      expect(after.cols).toContain("hand_col");
      expect(after.cols).not.toContain(INVENTED_DROP);
      expect(after.recorded).toBe(applied + 1);
    });

    it("a dropped migration table is a cleared journal: the first start replays", async () => {
      await dropAllSchemas(client);
      await runPostgres();
      await client.query("DROP SCHEMA drizzle CASCADE");
      await runPostgres();
      const journal = JSON.parse(fs.readFileSync(journalPath(), "utf8")) as {
        entries: unknown[];
      };
      expect((await state()).recorded).toBe(journal.entries.length);
    });

    it("a pre-upgrade backup written east of UTC keeps each date's day", async () => {
      const saved = process.env.TZ;
      process.env.TZ = "Pacific/Kiritimati";
      try {
        await dropAllSchemas(client);
        await runPostgres();
        await client.query(
          "INSERT INTO people (name, date_of_birth) VALUES ('Invented Dated', '1980-06-15')",
        );
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        const before = new Set(fs.readdirSync(testDb.backupDir));
        await runPostgres();
        const file = fs
          .readdirSync(testDb.backupDir)
          .find((f) => !before.has(f) && f.endsWith(".json"))!;
        const backup = JSON.parse(
          fs.readFileSync(path.join(testDb.backupDir, file), "utf8"),
        ) as { tables: { people: { date_of_birth: unknown }[] } };
        expect(backup.tables.people.map((p) => p.date_of_birth)).toEqual([
          "1980-06-15",
        ]);
      } finally {
        if (saved === undefined) delete process.env.TZ;
        else process.env.TZ = saved;
      }
    });

    it("rolls back the tag's earlier converter and every pending tag", async () => {
      const applied = await installBehind();
      const before = await state();
      hook.converters[TAG] = [renames, refuses];
      const run = runPostgres();
      await expect(run).rejects.toThrow(MigrationRefusal);
      await expect(run).rejects.not.toThrow(new RegExp(SECRET));
      const after = await state();
      expect(after).toEqual(before);
      expect(after.recorded).toBe(applied);
      expect(after.cols).toContain(INVENTED_DROP); // the tag not applied
    });

    it("a converter asking for a missing ENCRYPTION_KEY refuses, and everything rolls back", async () => {
      const applied = await installBehind();
      await client.query(
        "INSERT INTO app_settings (key, value) VALUES ('secret_c', $1::jsonb)",
        [JSON.stringify(SECRET)],
      );
      const before = await state();
      const key = process.env.ENCRYPTION_KEY;
      delete process.env.ENCRYPTION_KEY;
      hook.converters[TAG] = [renames, encrypts];
      try {
        await expect(runPostgres()).rejects.toThrow(
          /^Stored credentials must be encrypted, and ENCRYPTION_KEY is missing/,
        );
      } finally {
        process.env.ENCRYPTION_KEY = key;
      }
      expect(await state()).toEqual(before);
      expect(before.recorded).toBe(applied);
    });
  },
);
