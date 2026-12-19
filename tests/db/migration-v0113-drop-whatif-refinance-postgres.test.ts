/**
 * The what-if refinance tag through the real migrator on PostgreSQL (db-migrate.ts's runPostgres,
 * run as the image runs it): an install at the tag before it loses the refinance rate and term and
 * keeps its saved what-if, as a pending migration and in a squash replay, twice over. Its
 * pre-upgrade backup holds the two columns, and restores without them.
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
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import pgJournal from "../../drizzle/meta/_journal.json";
import {
  DROPPED_COLUMNS,
  KEPT_COLUMNS,
  KEPT_ROW,
  TABLE,
  TAG,
  insertWhatIf,
} from "./drop-whatif-refinance-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const EXPECTED = { columns: KEPT_COLUMNS, rows: [KEPT_ROW] };

describe.skipIf(skipWithoutPostgres)(
  "the what-if refinance tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-whatif-refinance");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-whatif-refinance-pg-"),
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

    /** An empty database migrated to just before the tag, holding the invented what-if; the
     *  journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      const s = insertWhatIf("pg");
      await client.query(s.sql, s.params);
    }

    /** The table's columns and its rows. */
    const state = async () => {
      const columns = await client.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position",
        [TABLE],
      );
      const rows = await client.query(
        `SELECT ${KEPT_COLUMNS.join(", ")} FROM ${TABLE} ORDER BY id`,
      );
      return {
        columns: columns.rows.map((c) => c.column_name),
        rows: rows.rows,
      };
    };

    it("drops as a pending migration, and a later start changes nothing; the pre-upgrade backup keeps the columns and restores without them", async () => {
      fs.rmSync(path.join(dir, "backups"), { recursive: true, force: true });
      await installBefore();
      migrate();
      expect(await state()).toEqual(EXPECTED);
      const [file] = fs.readdirSync(path.join(dir, "backups"));
      const backup = JSON.parse(
        fs.readFileSync(path.join(dir, "backups", file!), "utf8"),
      ) as { schemaVersion: string; tables: Record<string, unknown[]> };
      expect(Object.keys(backup.tables[TABLE]![0] as object)).toEqual(
        expect.arrayContaining(DROPPED_COLUMNS),
      );
      const { tables } = transformBackupToCurrentSchema(
        backup.tables,
        backup.schemaVersion,
        pgJournal.entries.at(-1)!.tag,
      );
      for (const row of tables[TABLE] ?? [])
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
