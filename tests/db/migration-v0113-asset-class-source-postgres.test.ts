/**
 * The asset-class source tag through the real migrator on PostgreSQL
 * (db-migrate.ts's runPostgres, run as the image runs it): an install
 * holding the class rows as shipped before the tag ends with today's
 * shipped rows, as a pending migration and in a squash replay, twice over;
 * a fresh install seeded from the shipped file holds the same rows. Only
 * when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL job):
 * it drops the database's schemas.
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
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import {
  TAG,
  insertsBeforeTag,
  shippedView,
  storedView,
} from "./asset-class-source-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const FILE = readSimulationPresetsFile();
const SHIPPED = shippedView(FILE);

describe.skipIf(skipWithoutPostgres)(
  "the asset-class source tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-class-source");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-class-source-pg-"),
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

    /** An empty database migrated to just before the tag, holding the old
     *  shipped preset rows; the journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const s of insertsBeforeTag(FILE, "pg"))
        await client.query(s.sql, s.params);
    }

    /** The class rows as stored, read as shippedView reads the file. */
    const stored = async () =>
      storedView(
        (
          await client.query<Record<string, unknown>>(
            "SELECT * FROM asset_class_params",
          )
        ).rows,
      );

    it("converts as a pending migration, and a later start writes nothing", async () => {
      await installBefore();
      migrate();
      expect(await stored()).toEqual(SHIPPED);
      migrate();
      expect(await stored()).toEqual(SHIPPED);
    });

    it("a squash replay (a cleared journal) twice over keeps today's rows", async () => {
      await installBefore();
      migrate();
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await stored()).toEqual(SHIPPED);
      }
    });

    it("a fresh install seeded from the shipped file holds the same rows", async () => {
      await dropAllSchemas(client);
      migrate();
      expect(await stored()).toEqual(SHIPPED);
    });
  },
);
