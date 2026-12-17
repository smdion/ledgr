/**
 * The preset tweaks tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres,
 * run as the image runs it): an install at the tag before it loses the tweak columns and the
 * override table and keeps every preset row and glide-path row, as a pending migration and in a
 * squash replay, twice over. Its pre-upgrade backup holds the override, and restores without it.
 * Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL job): it drops the
 * database's schemas.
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
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import { insertsBeforeTag } from "./asset-class-source-cases";
import {
  DROPPED_TABLE,
  KEPT_COLUMNS,
  OVERRIDE,
  PRESET_ID,
  TAG,
  TWEAKS,
} from "./drop-preset-tweaks-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const PRESETS = readSimulationPresetsFile();

/** The preset rows as the install held them, and its glide-path row count. */
const KEPT = {
  presets: PRESETS.mc_presets.map((p, i) => ({
    id: i + 1,
    key: p.key,
    label: p.label,
    default_trials: p.default_trials,
    sort_order: p.sort_order,
    is_active: p.is_active,
  })),
  mixRows: PRESETS.mc_preset_glide_paths.length,
};
const EXPECTED = { table: false, columns: KEPT_COLUMNS, ...KEPT };

describe.skipIf(skipWithoutPostgres)(
  "the preset tweaks tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-preset-tweaks");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-preset-tweaks-pg-"),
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
      env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
      delete env.LEDGR_SKIP_PREMIGRATION_BACKUP;
      const r = spawnSync(TSX, [path.join(REPO, "db-migrate.ts")], {
        cwd: dir,
        env,
        encoding: "utf8",
        timeout: 180_000,
      });
      if (r.status !== 0) throw childFailure("db-migrate.ts", r);
    }

    /** An empty database migrated to just before the tag, holding the invented rows; the
     *  journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const s of insertsBeforeTag(PRESETS, "pg"))
        await client.query(s.sql, s.params);
      const columns = Object.keys(TWEAKS);
      await client.query(
        `UPDATE mc_presets SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(", ")} WHERE id = $${columns.length + 1}`,
        [...Object.values(TWEAKS), PRESET_ID],
      );
      await client.query(
        `INSERT INTO ${DROPPED_TABLE} (id, preset_id, asset_class_id, mean_return) VALUES ($1, $2, $3, $4)`,
        Object.values(OVERRIDE),
      );
    }

    /** Whether the table is there, the preset columns, and the preset and mix rows. */
    const state = async () => {
      const table = await client.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = $1",
        [DROPPED_TABLE],
      );
      const columns = await client.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'mc_presets' ORDER BY ordinal_position",
      );
      const presets = await client.query(
        `SELECT ${KEPT_COLUMNS.join(", ")} FROM mc_presets ORDER BY id`,
      );
      const mix = await client.query<{ n: string }>(
        "SELECT count(*) AS n FROM mc_preset_glide_paths",
      );
      return {
        table: table.rows.length === 1,
        columns: columns.rows.map((c) => c.column_name),
        presets: presets.rows,
        mixRows: Number(mix.rows[0]!.n),
      };
    };

    it("drops as a pending migration, and a later start changes nothing; the pre-upgrade backup keeps the override and restores without it", async () => {
      fs.rmSync(path.join(dir, "backups"), { recursive: true, force: true });
      await installBefore();
      migrate();
      expect(await state()).toEqual(EXPECTED);
      const [file] = fs.readdirSync(path.join(dir, "backups"));
      const backup = JSON.parse(
        fs.readFileSync(path.join(dir, "backups", file!), "utf8"),
      ) as { schemaVersion: string; tables: Record<string, unknown[]> };
      expect(backup.tables[DROPPED_TABLE]).toHaveLength(1);
      const { tables } = transformBackupToCurrentSchema(
        backup.tables,
        backup.schemaVersion,
        pgJournal.entries.at(-1)!.tag,
      );
      expect(tables).not.toHaveProperty(DROPPED_TABLE);
      for (const row of tables["mc_presets"] ?? [])
        expect(Object.keys(row as object).sort()).toEqual(
          [...KEPT_COLUMNS].sort(),
        );
      migrate();
      expect(await state()).toEqual(EXPECTED);
    });

    it("a squash replay (a cleared journal) twice over keeps the drop", async () => {
      await installBefore();
      migrate();
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await state()).toEqual(EXPECTED);
      }
    });
  },
);
