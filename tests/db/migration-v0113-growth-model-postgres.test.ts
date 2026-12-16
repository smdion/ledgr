/**
 * The growth-model tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres, run
 * as the image runs it): each kind of install (K1 to K9, growth-model-cases.ts) gets the glide
 * path keys, Custom rows and merge value the restore step gives it; a later start writes
 * nothing, and a squash replay twice over keeps every profile as converted. Only when
 * TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL job): it drops the database's
 * schemas.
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
import { CASES, SYSTEM, TAG, type Case } from "./growth-model-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const RETIRED_AND_MERGE = [
  "current_glide_path",
  "growth_model_merge",
  "simulation_preset",
  "simulation_return_centre",
];

type Row = Record<string, unknown>;

describe.skipIf(skipWithoutPostgres)(
  "the growth-model tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, once per kind of install.
  { timeout: 900_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-growth-model");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-growth-pg-"));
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

    const insert = async (table: string, rows: readonly Row[]) => {
      for (const row of rows) {
        const columns = Object.keys(row);
        const marks = columns.map((_, i) => `$${i + 1}`).join(", ");
        await client.query(
          `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${marks})`,
          columns.map((c) => row[c]),
        );
      }
    };

    /** An empty database migrated to just before the tag, holding one kind of install. A case
     *  with no rate table holds a typed one. */
    async function installBefore(c: Case) {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      await insert("asset_class_params", [
        { id: 1, name: "Stocks", mean_return: "0.07", std_dev: "0.15" },
        { id: 2, name: "Bonds", mean_return: "0.04", std_dev: "0.05" },
      ]);
      const named = (p: Row) => ({ ...p, label: p["key"], description: "" });
      await insert("mc_presets", SYSTEM.mc_presets.map(named));
      await insert("mc_preset_glide_paths", SYSTEM.mc_preset_glide_paths);
      await insert(
        "retirement_profiles",
        c.profiles.map((p) => ({ id: p["id"], name: p["name"] })),
      );
      await insert("glide_path_allocations", c.allocations);
      for (const s of c.settings)
        await client.query(
          "INSERT INTO app_settings (key, value) VALUES ($1, $2::jsonb)",
          [s.key, JSON.stringify(s.value)],
        );
      await insert(
        "return_rate_table",
        c.rates ?? [{ id: 1, age: 0, rate_of_return: "0.070000" }],
      );
    }

    /** What the tag leaves, in the case list's terms. */
    async function stored() {
      const profiles = await client.query<{ glide_path: string }>(
        "SELECT glide_path FROM retirement_profiles ORDER BY id",
      );
      const own = await client.query<{ profile_id: number; n: string }>(
        "SELECT profile_id, count(*) AS n FROM retirement_profile_glide_paths GROUP BY profile_id",
      );
      const settings = await client.query<{ key: string; value: unknown }>(
        "SELECT key, value FROM app_settings WHERE key = ANY($1) ORDER BY key",
        [RETIRED_AND_MERGE],
      );
      const merge = settings.rows.find((s) => s.key === "growth_model_merge");
      const rates = await client.query<{ n: string }>(
        "SELECT count(*) AS n FROM return_rate_table",
      );
      return {
        rates: Number(rates.rows[0]?.n),
        glidePaths: profiles.rows.map((p) => p.glide_path),
        copied: Object.fromEntries(
          own.rows.map((r) => [r.profile_id, Number(r.n)]),
        ),
        keysLeft: settings.rows.map((s) => s.key),
        merge: merge ? merge.value : null,
      };
    }

    const expected = (c: Case) => ({
      rates: c.ratesLeft ?? c.rates?.length ?? 1,
      glidePaths: c.glidePaths,
      copied: c.copied,
      keysLeft: c.keysLeft,
      merge: c.merge,
    });

    it("converts every kind as the restore step does, and a later start writes nothing", async () => {
      for (const c of CASES) {
        await installBefore(c);
        migrate();
        expect([c.kind, await stored()]).toEqual([c.kind, expected(c)]);
        migrate();
        expect([c.kind, await stored()]).toEqual([c.kind, expected(c)]);
      }
    });

    it("a squash replay (a cleared journal) twice over keeps every profile as converted", async () => {
      for (const c of CASES.filter((x) => /^K[458]/.test(x.kind))) {
        await installBefore(c);
        migrate();
        for (let run = 0; run < 2; run++) {
          await client.query("DELETE FROM drizzle.__drizzle_migrations");
          migrate();
          expect([c.kind, run, await stored()]).toEqual([
            c.kind,
            run,
            expected(c),
          ]);
        }
      }
    });
  },
);
