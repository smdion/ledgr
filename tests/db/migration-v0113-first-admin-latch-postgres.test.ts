/**
 * The first-admin latch tag through the real migrator on PostgreSQL (db-migrate.ts's
 * runPostgres, run as the image runs it): an install with a person and no
 * `onboarding_completed` gets it true; a set flag stays. As a pending migration and in a
 * squash replay, twice over. Only when TEST_DATABASE_URL names a throwaway database (CI's
 * PostgreSQL job): it drops the database's schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { childFailure } from "../helpers/child-failure";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { CASES, TAG, UNSET, type LatchCase } from "./first-admin-latch-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");

describe.skipIf(skipWithoutPostgres)(
  "the first-admin latch tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 360_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-admin-latch");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-admin-latch-pg-"),
      );
      fs.cpSync(path.join(REPO, "drizzle"), path.join(dir, "drizzle"), {
        recursive: true,
      });
      for (const data of ["tax-data", "reference-data"])
        fs.symlinkSync(path.join(REPO, data), path.join(dir, data));
    });
    afterAll(async () => {
      if (client) await dropAllSchemas(client);
      await client?.end();
      testDb?.restore();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    });

    /** `tsx db-migrate.ts` in the scratch folder: runPostgres for real. */
    function migrate(): void {
      const env: NodeJS.ProcessEnv = { ...process.env };
      for (const key of Object.keys(env))
        if (key.startsWith("VITEST")) delete env[key];
      const r = spawnSync(TSX, [path.join(REPO, "db-migrate.ts")], {
        cwd: dir,
        env,
        encoding: "utf8",
        timeout: 180_000,
      });
      if (r.status !== 0) throw childFailure("db-migrate.ts", r);
    }

    /** An empty database migrated to just before the tag, holding the
     *  case's rows; the journal is then the shipped one. */
    async function installBefore(c: LatchCase) {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      if (c.person)
        await client.query(
          "INSERT INTO people (name, date_of_birth) VALUES ('Invented Saver', '1980-06-15')",
        );
      if (c.before !== null)
        await client.query(
          "INSERT INTO app_settings (key, value) VALUES ('onboarding_completed', $1::jsonb)",
          [c.before],
        );
    }

    /** The stored flag's JSON text, or null for no row. */
    const flag = async () => {
      const { rows } = await client.query<{ value: string }>(
        "SELECT value::text AS value FROM app_settings WHERE key = 'onboarding_completed'",
      );
      return rows[0]?.value ?? null;
    };

    it.each(CASES)("$name: as a pending migration", async (c) => {
      await installBefore(c);
      migrate();
      expect(await flag()).toBe(c.after);
    });

    it.each([UNSET, CASES[2]!])(
      "$name: a later start, then a squash replay (a cleared journal) twice over, keeps the flag",
      async (c) => {
        await installBefore(c);
        migrate();
        migrate();
        expect(await flag()).toBe(c.after);
        for (let run = 0; run < 2; run++) {
          await client.query("DELETE FROM drizzle.__drizzle_migrations");
          migrate();
          expect(await flag()).toBe(c.after);
        }
      },
    );
  },
);
