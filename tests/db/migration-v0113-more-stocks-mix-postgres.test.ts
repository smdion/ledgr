/**
 * The More stocks mix tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres,
 * run as the image runs it): an install whose built-in rows hold mixes Ledgr shipped ends with none
 * (the published mixes tag runs after this one), and a household's own mix stays; as a pending
 * migration and in a squash replay, twice over. Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL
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
import { installSchemaBefore } from "./install-before";
import {
  EDITED,
  OLD_MIX,
  presetTables,
  storedMix,
  TAG,
  withoutZeros,
  type Mix,
} from "./more-stocks-mix-cases";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");

describe.skipIf(skipWithoutPostgres)(
  "the More stocks mix tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-more-stocks-mix");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-more-stocks-pg-"),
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

    /** An empty database migrated to just before the tag, its preset tables holding More stocks
     *  as `more` and Balanced as shipped; the journal is then the shipped one. */
    async function installBefore(more: Mix) {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      const tables = presetTables(more);
      for (const c of tables["asset_class_params"]!)
        await client.query(
          "INSERT INTO asset_class_params (id, name, mean_return, std_dev) VALUES ($1, $2, 0.05, 0.1)",
          [c["id"], c["name"]],
        );
      for (const p of tables["mc_presets"]!)
        await client.query(
          "INSERT INTO mc_presets (id, key, label, description) VALUES ($1, $2, $2, '')",
          [p["id"], p["key"]],
        );
      for (const r of tables["mc_preset_glide_paths"]!)
        await client.query(
          "INSERT INTO mc_preset_glide_paths (id, preset_id, age, asset_class_id, allocation) VALUES ($1, $2, $3, $4, $5)",
          [
            r["id"],
            r["preset_id"],
            r["age"],
            r["asset_class_id"],
            r["allocation"],
          ],
        );
    }

    const stored = async () =>
      (
        await client.query<Record<string, unknown>>(
          "SELECT * FROM mc_preset_glide_paths ORDER BY id",
        )
      ).rows;

    it("an untouched install ends with no rows, so it reads the published mixes, and a later start writes nothing", async () => {
      await installBefore(OLD_MIX);
      expect(storedMix(await stored())).toEqual(withoutZeros(OLD_MIX));
      migrate();
      expect(await stored()).toEqual([]);
      migrate();
      expect(await stored()).toEqual([]);
    });

    it.each(EDITED)("an edited install (%s) keeps its rows", async (_, mix) => {
      await installBefore(mix);
      const before = (await stored()).filter((r) => r["preset_id"] === 1);
      migrate();
      expect(await stored()).toEqual(before);
    });

    it("a squash replay (a cleared journal) twice over keeps the same rows", async () => {
      await installBefore(EDITED[0]![1]);
      migrate();
      const after = await stored();
      expect(storedMix(after)).toEqual(withoutZeros(EDITED[0]![1]));
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await stored()).toEqual(after);
      }
    });
  },
);
