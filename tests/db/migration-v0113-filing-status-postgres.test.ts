/**
 * The filing-status tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres,
 * run as the image runs it): an install with no saved return status gets its W-4 box as one and
 * the marker to confirm it, the status a jsonb string; as a pending migration and in a squash
 * replay, twice over. Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL
 * job): it drops the database's schemas.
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
import { MARKER_KEY, TAG } from "./filing-status-cases";
import { installSchemaBefore } from "./install-before";
import { complete } from "./salary-entries-cases";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const AFTER = [
  { key: "tax_filing_status", value: "Single" },
  { key: MARKER_KEY, value: "fromW4" },
];

describe.skipIf(skipWithoutPostgres)(
  "the filing-status tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-filing-status");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-filing-status-pg-"),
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

    /** An empty database migrated to just before the tag: one person, one
     *  current job whose active Salary Profile entry ticks Single. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      await client.query(
        "INSERT INTO people (id, name, date_of_birth, is_primary_user) VALUES (1, 'Invented', '1980-01-01', true)",
      );
      await client.query(
        "INSERT INTO jobs (id, person_id, employer_name, start_date, is_speculative) VALUES (1, 1, 'Invented employer', '2020-01-01', false)",
      );
      // Past the install's own profile, and made active over its setting.
      await client.query(
        "INSERT INTO salary_profiles (id, name, salaries) VALUES (901, 'Invented', $1::jsonb)",
        [JSON.stringify({ "1": complete({ w4FilingStatus: "Single" }) })],
      );
      await client.query(
        "INSERT INTO app_settings (key, value) VALUES ('active_salary_profile_id', '901'::jsonb) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
      );
    }

    /** The settings the tag writes, as stored. */
    const written = async () => {
      const { rows } = await client.query<{ key: string; value: unknown }>(
        "SELECT key, value FROM app_settings WHERE key IN ($1, $2) ORDER BY key",
        ["tax_filing_status", MARKER_KEY],
      );
      return rows;
    };

    it("converts as a pending migration, and a later start writes nothing", async () => {
      await installBefore();
      migrate();
      expect(await written()).toEqual(AFTER);
      migrate();
      expect(await written()).toEqual(AFTER);
    });

    it("a squash replay (a cleared journal) twice over keeps the status and the marker", async () => {
      await installBefore();
      migrate();
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await written()).toEqual(AFTER);
      }
    });
  },
);
