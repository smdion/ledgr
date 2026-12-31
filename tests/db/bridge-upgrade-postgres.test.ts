/**
 * Which PostgreSQL databases this version opens (bridge-upgrade-cases.ts).
 * Only when TEST_DATABASE_URL names a throwaway database (CI's PostgreSQL
 * job): it drops its schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { afterAll, beforeAll, describe } from "vitest";
import pg from "pg";
import * as fs from "node:fs";
import * as path from "node:path";
import { migratePostgresSchema } from "../../db-migrate";
import { BRIDGE_PG } from "@/lib/db/migrate/bridge-line";
import { buildBridgePostgres } from "./bridge-database";
import { bridgeUpgradeCases } from "./bridge-upgrade-cases";

describe.skipIf(skipWithoutPostgres)(
  "the upgrade from v0.12.8 (PostgreSQL)",
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("bridge-upgrade");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
    });
    afterAll(async () => {
      if (client) await dropAllSchemas(client);
      await client?.end();
      testDb?.restore();
    });

    const clearBackups = () => {
      for (const file of fs.readdirSync(testDb.backupDir))
        fs.unlinkSync(path.join(testDb.backupDir, file));
    };
    const tables = async () =>
      (
        await client.query<{ name: string }>(
          "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
        )
      ).rows.map((r) => r.name);

    bridgeUpgradeCases({
      migrationsTable: "drizzle.__drizzle_migrations",
      bridge: BRIDGE_PG,
      reset: async () => {
        await dropAllSchemas(client);
        clearBackups();
      },
      buildBridge: () => buildBridgePostgres(client),
      exec: async (sql) => void (await client.query(sql)),
      rows: async (sql) => (await client.query(sql)).rows,
      tables,
      migrate: migratePostgresSchema,
      schema: async () =>
        (
          await client.query<{ line: string }>(`
            SELECT concat_ws(' ', table_name, column_name, data_type, numeric_precision, numeric_scale,
                             is_nullable, column_default) AS line
              FROM information_schema.columns WHERE table_schema = 'public'
            UNION ALL
            SELECT conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
              FROM pg_constraint WHERE connamespace = 'public'::regnamespace
            UNION ALL
            SELECT indexdef FROM pg_indexes WHERE schemaname = 'public'`)
        ).rows
          .map((r) => r.line)
          .sort(),
      empty: async (kept) => {
        const emptied = (await tables()).filter((t) => !kept.includes(t));
        await client.query("SET session_replication_role = replica");
        for (const t of emptied) await client.query(`DELETE FROM "${t}"`);
        await client.query("RESET session_replication_role");
      },
      backups: () => fs.readdirSync(testDb.backupDir),
      clearBackups,
      backupLabel: (file) =>
        (
          JSON.parse(
            fs.readFileSync(path.join(testDb.backupDir, file), "utf8"),
          ) as { schemaVersion: string }
        ).schemaVersion,
    });
  },
  120_000,
);
