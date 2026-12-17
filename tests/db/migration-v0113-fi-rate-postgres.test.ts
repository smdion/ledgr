/**
 * The FI rate tag through the real migrator on PostgreSQL (db-migrate.ts's
 * runPostgres, run as the image runs it): each Retirement Profile's FI rate
 * takes its household settings row's Initial Withdrawal Rate; as a pending
 * migration and in a squash replay, twice over. Only when TEST_DATABASE_URL
 * names a throwaway database (CI's PostgreSQL job): it drops the database's
 * schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import {
  AFTER,
  PEOPLE,
  PROFILES,
  SETTINGS,
  SETTINGS_COLUMNS,
  SETTINGS_VALUES,
  TAG,
} from "./fi-rate-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");

describe.skipIf(skipWithoutPostgres)(
  "the FI rate tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-fi-rate");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-fi-rate-pg-"));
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
      if (r.status !== 0)
        throw new Error(
          `db-migrate.ts exited ${r.status}:\n${r.stderr}\n${r.stdout}`,
        );
    }

    /** An empty database migrated to just before the tag, holding the
     *  invented rows; the journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const p of PEOPLE)
        await client.query(
          "INSERT INTO people (id, name, date_of_birth, is_primary_user) VALUES ($1, $2, '1980-01-01', $3)",
          [p.id, p.name, p.primary],
        );
      for (const p of PROFILES)
        await client.query(
          "INSERT INTO retirement_profiles (id, name) VALUES ($1, $2)",
          [p.id, p.name],
        );
      for (const s of SETTINGS)
        await client.query(
          `INSERT INTO retirement_settings (id, profile_id, person_id, withdrawal_rate, ${SETTINGS_COLUMNS}) VALUES ($1, $2, $3, $4, ${SETTINGS_VALUES})`,
          [s.id, s.profileId, s.personId, s.withdrawalRate],
        );
    }

    const rates = async () =>
      (
        await client.query<{ rate: string | null }>(
          "SELECT fi_rate AS rate FROM retirement_profiles ORDER BY id",
        )
      ).rows.map((r) => (r.rate == null ? null : Number(r.rate)));

    it("converts as a pending migration, and a later start writes nothing", async () => {
      await installBefore();
      migrate();
      expect(await rates()).toEqual(AFTER);
      migrate();
      expect(await rates()).toEqual(AFTER);
    });

    it("a squash replay (a cleared journal) twice over keeps the FI rates", async () => {
      await installBefore();
      migrate();
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await rates()).toEqual(AFTER);
      }
    });
  },
);
