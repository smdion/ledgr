/**
 * The Vanguard returns tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres,
 * run as the image runs it): the class rows as tag 0042 leaves them end as today's shipped rows,
 * as a pending migration and in a squash replay, twice over; a household's own figures stay. Only
 * when TEST_DATABASE_URL names a throwaway database: it drops the database's schemas.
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
import { installSchemaBefore } from "./install-before";
import { shippedView, storedView } from "./asset-class-source-cases";
import {
  TAG,
  editedRows,
  insertsOf,
  ledgrRows,
} from "./vanguard-returns-cases";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const SHIPPED = shippedView(readSimulationPresetsFile());

describe.skipIf(skipWithoutPostgres)(
  "the Vanguard returns tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-vanguard");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-vanguard-pg-"));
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
    async function installBefore(rows = ledgrRows()) {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const s of insertsOf(rows, "pg"))
        await client.query(s.sql, s.params);
    }
    const stored = async () =>
      storedView(
        (
          await client.query<Record<string, unknown>>(
            "SELECT * FROM asset_class_params",
          )
        ).rows,
      );

    it("converts as a pending migration, and squash replays twice over keep the rows", async () => {
      await installBefore();
      migrate();
      expect(await stored()).toEqual(SHIPPED);
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await stored()).toEqual(SHIPPED);
      }
    });

    it("a household's own figures stay as stored, with no source", async () => {
      await installBefore(editedRows());
      migrate();
      expect((await stored()).find((c) => c.name === "Cash")).toMatchObject({
        mean_return: 0.03,
        std_dev: 0.02,
        source: null,
        kind: "arithmetic",
      });
    });
  },
);
