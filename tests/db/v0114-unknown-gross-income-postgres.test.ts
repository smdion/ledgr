/**
 * The tag that lets a year's gross income be unknown (null), through the real
 * PostgreSQL migrator: each stored row stays as it was, $0 included, and a
 * row saved without the column is unknown, not $0. Invented rows only. Only
 * when TEST_DATABASE_URL names a throwaway database: it drops its schemas.
 */
// First: its mocks must be in place before any app module loads.
import {
  dropAllSchemas,
  pointAtTestDatabase,
  skipWithoutPostgres,
} from "../routers/setup-postgres";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { migratePostgresSchema } from "../../db-migrate";
import journal from "../../drizzle/meta/_journal.json";

const REPO = process.cwd();
const AT = journal.entries.findIndex((e) =>
  e.tag.endsWith("_unknown_gross_income"),
);

describe.skipIf(skipWithoutPostgres)(
  "the unknown gross income tag (PostgreSQL)",
  () => {
    let testDb: ReturnType<typeof pointAtTestDatabase>;
    let client: pg.Client;
    let dir: string;

    beforeAll(async () => {
      testDb = pointAtTestDatabase("unknown-gross-income");
      client = new pg.Client({ connectionString: testDb.url });
      await client.connect();
      dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-unknown-income-pg-"));
      fs.cpSync(path.join(REPO, "drizzle"), path.join(dir, "drizzle"), {
        recursive: true,
      });
      process.chdir(dir);
    });
    afterAll(async () => {
      process.chdir(REPO);
      if (client) await dropAllSchemas(client);
      await client?.end();
      testDb?.restore();
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    });

    const setJournal = (entries: unknown[]) =>
      fs.writeFileSync(
        path.join(dir, "drizzle", "meta", "_journal.json"),
        JSON.stringify({ ...journal, entries }),
      );
    const rows = async () =>
      (await client.query("SELECT * FROM net_worth_annual ORDER BY id")).rows;

    it("keeps every stored row, $0 income included, and drops the $0 default", async () => {
      await dropAllSchemas(client);
      setJournal(journal.entries.slice(0, AT));
      await migratePostgresSchema();
      await client.query(
        `INSERT INTO net_worth_annual (year_end_date, gross_income, combined_agi, portfolio_by_tax_location)
         VALUES ('2022-12-31', 0, 90000, '{}'), ('2023-12-31', 101000.50, 0, '{}')`,
      );
      const before = await rows();

      // Up to this tag only: a later one drops two of the table's columns.
      setJournal(journal.entries.slice(0, AT + 1));
      await migratePostgresSchema();
      expect(await rows()).toEqual(before);

      await client.query(
        `INSERT INTO net_worth_annual (year_end_date, portfolio_by_tax_location) VALUES ('2024-12-31', '{}')`,
      );
      expect((await rows()).at(-1)).toMatchObject({
        gross_income: null,
        combined_agi: "0.00",
      });
    });
  },
);
