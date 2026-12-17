/**
 * The drop tag through the real migrator on PostgreSQL (db-migrate.ts's
 * runPostgres, run as the image runs it): an install at v0.11.2 loses the
 * per-person budget table and the marker, and keeps its changes; as a pending
 * migration and in a squash replay, twice over. Only when TEST_DATABASE_URL
 * names a throwaway database (CI's PostgreSQL job): it drops its schemas.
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
  OLD_ROWS,
  PEOPLE,
  PROFILES,
  TAG as COPY_TAG,
} from "./budget-changes-cases";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import {
  CHANGES,
  EXPECTED,
  SETTINGS,
  TAG,
} from "./drop-budget-overrides-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");

describe.skipIf(skipWithoutPostgres)(
  "the drop tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-drop-budget-overrides");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-migration-drop-pg-"));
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
      if (r.status !== 0)
        throw new Error(
          `db-migrate.ts exited ${r.status}:\n${r.stderr}\n${r.stdout}`,
        );
    }

    /** An empty database migrated to just before `tag`, holding the
     *  invented rows (from the copy tag on, the copied changes and marker);
     *  the journal is then the shipped one. */
    async function installBefore(tag = TAG) {
      await dropAllSchemas(client);
      installSchemaBefore(dir, tag);
      for (const p of PEOPLE)
        await client.query(
          "INSERT INTO people (id, name, date_of_birth, is_primary_user) VALUES ($1, $2, '1980-01-01', $3)",
          [p.id, p.name, p.is_primary_user],
        );
      for (const p of PROFILES)
        await client.query(
          "INSERT INTO retirement_profiles (id, name) VALUES ($1, $2)",
          [p.id, p.name],
        );
      for (const r of OLD_ROWS)
        await client.query(
          "INSERT INTO retirement_budget_overrides (id, person_id, projection_year, override_monthly_budget, notes) VALUES ($1, $2, $3, $4, $5)",
          [
            r.id,
            r.person_id,
            r.projection_year,
            r.override_monthly_budget,
            r.notes,
          ],
        );
      if (tag === COPY_TAG) return;
      for (const c of CHANGES)
        await client.query(
          "INSERT INTO retirement_budget_changes (id, profile_id, projection_year, override_monthly_budget) VALUES ($1, $2, $3, $4)",
          [c.id, c.profile_id, c.projection_year, c.override_monthly_budget],
        );
      for (const s of SETTINGS)
        await client.query(
          "INSERT INTO app_settings (id, key, value) VALUES ($1, $2, $3)",
          [s.id, s.key, JSON.stringify(s.value)],
        );
    }

    /** Whether the old table is there, the settings' keys, and the changes. */
    const state = async () => {
      const table = await client.query<{ present: boolean }>(
        "SELECT to_regclass('retirement_budget_overrides') IS NOT NULL AS present",
      );
      const keys = await client.query<{ key: string }>(
        "SELECT key FROM app_settings WHERE key = ANY($1) ORDER BY key",
        [SETTINGS.map((s) => s.key)],
      );
      const changes = await client.query<Record<string, unknown>>(
        "SELECT id, profile_id, projection_year, override_monthly_budget FROM retirement_budget_changes ORDER BY id",
      );
      return {
        oldTable: table.rows[0]!.present,
        keys: keys.rows.map((r) => r.key),
        changes: changes.rows.map((c) => ({
          ...c,
          override_monthly_budget: Number(c["override_monthly_budget"]),
        })),
      };
    };

    it("drops as a pending migration, and a later start writes nothing", async () => {
      await installBefore();
      migrate();
      expect(await state()).toEqual(EXPECTED);
      migrate();
      expect(await state()).toEqual(EXPECTED);
    });

    it("an upgrade from v0.11.1 keeps the per-person rows in its pre-upgrade backup, which restores them as changes", async () => {
      fs.rmSync(path.join(dir, "backups"), { recursive: true, force: true });
      await installBefore(COPY_TAG);
      migrate();
      const [file] = fs.readdirSync(path.join(dir, "backups"));
      const backup = JSON.parse(
        fs.readFileSync(path.join(dir, "backups", file!), "utf8"),
      ) as { schemaVersion: string; tables: Record<string, unknown[]> };
      expect(backup.tables["retirement_budget_overrides"]).toHaveLength(
        OLD_ROWS.length,
      );
      const { tables } = transformBackupToCurrentSchema(
        backup.tables,
        backup.schemaVersion,
        pgJournal.entries.at(-1)!.tag,
      );
      const restored = (tables["retirement_budget_changes"] ?? []).map((c) => {
        const row = c as Record<string, unknown>;
        return {
          profileId: Number(row["profile_id"]),
          year: Number(row["projection_year"]),
          monthly: Number(row["override_monthly_budget"]),
          notes: row["notes"] ?? null,
        };
      });
      expect(
        restored.sort((a, b) => a.profileId - b.profileId || a.year - b.year),
      ).toEqual(AFTER);
      expect(tables).not.toHaveProperty("retirement_budget_overrides");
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
