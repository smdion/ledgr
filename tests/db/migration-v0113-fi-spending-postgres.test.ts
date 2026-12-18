/**
 * The FI target spending tag through the real migrator on PostgreSQL
 * (db-migrate.ts's runPostgres, run as the image runs it): an install at the
 * tag before it gets the columns, with every saved profile on Today's Budget
 * and every finalized year's FI target and its spending empty, as a pending
 * migration and in a squash replay, twice over; a choice and a year's record
 * saved since stay through every replay; a profile inserted without the
 * column is on Today's Budget. Only when TEST_DATABASE_URL names a throwaway
 * database (CI's PostgreSQL job): it drops the database's schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { childFailure } from "../helpers/child-failure";
import { installSchemaBefore } from "./install-before";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const TAG = "0046_v0113_fi_spending";
/** Invented profiles and finalized years. */
const PROFILE_IDS = [61, 62];
const YEARS = ["2023-12-31", "2024-12-31"];

type Profile = { id: number; spending: string };
type Year = { date: string; target: string | null; spending: string | null };

const DEFAULTED: Profile[] = PROFILE_IDS.map((id) => ({
  id,
  spending: "todays_budget",
}));
const EMPTY: Year[] = YEARS.map((date) => ({
  date,
  target: null,
  spending: null,
}));

describe.skipIf(skipWithoutPostgres)(
  "the FI target spending tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-fi-spending");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-fi-spending-pg-"),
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

    /** An empty database migrated to just before the tag, holding two
     *  profiles and two finalized years; the journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const id of PROFILE_IDS)
        await client.query(
          "INSERT INTO retirement_profiles (id, name) VALUES ($1, $2)",
          [id, `Invented ${id}`],
        );
      for (const date of YEARS)
        await client.query(
          "INSERT INTO net_worth_annual (year_end_date, portfolio_by_tax_location) VALUES ($1, '{}')",
          [date],
        );
    }

    const profiles = async () =>
      (
        await client.query<Profile>(
          "SELECT id, fi_spending AS spending FROM retirement_profiles WHERE id IN (61, 62, 63) ORDER BY id",
        )
      ).rows;
    const years = async () =>
      (
        await client.query<Year>(
          "SELECT year_end_date::text AS date, fi_target::text AS target, fi_spending AS spending FROM net_worth_annual ORDER BY year_end_date",
        )
      ).rows;

    it("adds the columns with every profile on Today's Budget and every year empty, and a later start writes nothing", async () => {
      await installBefore();
      migrate();
      expect(await profiles()).toEqual(DEFAULTED);
      expect(await years()).toEqual(EMPTY);
      migrate();
      expect(await profiles()).toEqual(DEFAULTED);
      expect(await years()).toEqual(EMPTY);
    });

    it("a squash replay (a cleared journal) twice over keeps a saved choice and a year's record", async () => {
      await installBefore();
      migrate();
      await client.query(
        "UPDATE retirement_profiles SET fi_spending = 'retirement_budget' WHERE id = 62",
      );
      await client.query(
        "UPDATE net_worth_annual SET fi_target = 1500000, fi_spending = 'retirement_budget' WHERE year_end_date = '2024-12-31'",
      );
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await profiles()).toEqual([
          { id: 61, spending: "todays_budget" },
          { id: 62, spending: "retirement_budget" },
        ]);
        expect(await years()).toEqual([
          EMPTY[0],
          {
            date: "2024-12-31",
            target: "1500000.00",
            spending: "retirement_budget",
          },
        ]);
      }
    });

    it("a profile inserted without the column is on Today's Budget", async () => {
      await installBefore();
      migrate();
      await client.query(
        "INSERT INTO retirement_profiles (id, name) VALUES (63, 'Invented 63')",
      );
      expect(await profiles()).toEqual([
        ...DEFAULTED,
        { id: 63, spending: "todays_budget" },
      ]);
    });
  },
);
