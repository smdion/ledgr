/**
 * The one-active-budget-profile tag through the real migrator on PostgreSQL (db-migrate.ts's
 * runPostgres, run as the image runs it): of three budget profiles marked active, the lowest id
 * stays active before the unique index goes on; as a pending migration and in a squash replay,
 * twice over. Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL job): it
 * drops the database's schemas.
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
import {
  ACTIVE_AFTER,
  ITEMS,
  PROFILES,
  TAG,
} from "./one-active-budget-profile-cases";
import { installSchemaBefore } from "./install-before";

const REPO = process.cwd();
const TSX = path.join(REPO, "node_modules", ".bin", "tsx");
const AFTER = {
  active: ACTIVE_AFTER,
  items: ITEMS.map(([id, profileId]) => [id, profileId]),
};

describe.skipIf(skipWithoutPostgres)(
  "the one-active-budget-profile tag through the real migrator (PostgreSQL)",
  // Each test spawns the real migrator, which can take as long as its spawn allows.
  { timeout: 180_000 },
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("migration-one-active-budget-profile");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(
        path.join(tmpdir(), "ledgr-migration-one-active-pg-"),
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

    /** An empty database migrated to just before the tag, holding the
     *  invented profiles and items; the journal is then the shipped one. */
    async function installBefore() {
      await dropAllSchemas(client);
      installSchemaBefore(dir, TAG);
      for (const [id, name, before] of PROFILES)
        await client.query(
          "INSERT INTO budget_profiles (id, name, column_labels, is_active) VALUES ($1, $2, $3::jsonb, $4)",
          [id, name, '["Standard"]', before],
        );
      for (const [id, profileId, amount] of ITEMS)
        await client.query(
          "INSERT INTO budget_items (id, profile_id, category, subcategory, amounts) VALUES ($1, $2, $3, $4, $5::jsonb)",
          [id, profileId, "Invented", "Invented line", `[${amount}]`],
        );
    }

    /** Each profile's active flag by id, and each item's profile. */
    const stored = async () => {
      const profiles = await client.query<{ id: number; is_active: boolean }>(
        "SELECT id, is_active FROM budget_profiles",
      );
      const items = await client.query<{ id: number; profile_id: number }>(
        "SELECT id, profile_id FROM budget_items ORDER BY id",
      );
      return {
        active: Object.fromEntries(
          profiles.rows.map((p) => [p.id, p.is_active]),
        ),
        items: items.rows.map((i) => [i.id, i.profile_id]),
      };
    };

    it("repairs as a pending migration, a later start writes nothing, and a second active row is refused", async () => {
      await installBefore();
      migrate();
      expect(await stored()).toEqual(AFTER);
      migrate();
      expect(await stored()).toEqual(AFTER);
      await expect(
        client.query(
          "UPDATE budget_profiles SET is_active = true WHERE id = 4",
        ),
      ).rejects.toThrow(/budget_profiles_one_active_idx/);
    });

    it("a squash replay (a cleared journal) twice over keeps one profile active", async () => {
      await installBefore();
      migrate();
      for (let run = 0; run < 2; run++) {
        await client.query("DELETE FROM drizzle.__drizzle_migrations");
        migrate();
        expect(await stored()).toEqual(AFTER);
      }
    });
  },
);
