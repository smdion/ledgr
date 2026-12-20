/**
 * The tag that lets a year's gross income be unknown (null), through the real
 * SQLite migrator: the table rebuild keeps every stored row as it was, $0
 * included, and a row saved without the column is unknown, not $0. A backup
 * keeps both, older ones included. Invented rows only.
 */
import "../routers/setup-mocks";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Database from "better-sqlite3";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";
import { createTestCaller } from "../routers/setup-app";
import * as schema from "@/lib/db/schema-sqlite";
import { exportBackup, importBackup } from "@/lib/db/backup/version-logic";
import { transformBackupToCurrentSchema } from "@/lib/db/backup/backup-transforms";
import { tagConverters } from "@/lib/db/migrate/migration-converters";
import { runSQLite } from "../../db-migrate";
import { admin } from "../fixtures/restore-callers";
import pgJournal from "../../drizzle/meta/_journal.json";
import sqliteJournal from "../../drizzle-sqlite/meta/_journal.json";
import { linkMigratorData } from "./migrator-data";

const REPO = process.cwd();
const TAGS = pgJournal.entries.map((e) => e.tag);
const AT = TAGS.findIndex((t) => t.endsWith("_unknown_gross_income"));
const LOCATION = `{"retirement":{"preTax":1000},"portfolio":{}}`;

describe("the unknown gross income tag (SQLite)", () => {
  let dir: string;
  const env = { ...process.env };
  const journalPath = () =>
    path.join(dir, "drizzle-sqlite", "meta", "_journal.json");
  const open = () => new Database(process.env.SQLITE_PATH!);
  const setJournal = (entries: unknown[]) =>
    fs.writeFileSync(
      journalPath(),
      JSON.stringify({ ...sqliteJournal, entries }),
    );
  const rows = () => {
    const db = open();
    const all = db.prepare("SELECT * FROM net_worth_annual ORDER BY id").all();
    db.close();
    return all;
  };

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(tmpdir(), "ledgr-unknown-income-"));
    fs.cpSync(
      path.join(REPO, "drizzle-sqlite"),
      path.join(dir, "drizzle-sqlite"),
      { recursive: true },
    );
    linkMigratorData(REPO, dir);
    process.env.SQLITE_PATH = path.join(dir, "ledgr.db");
    process.env.LEDGR_BACKUP_DIR = path.join(dir, "backups");
    delete process.env.LEDGR_SKIP_PREMIGRATION_BACKUP;
    process.chdir(dir);
  });
  afterEach(() => {
    process.chdir(REPO);
    process.env = { ...env };
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("keeps every stored row, $0 income included, and drops the $0 default", () => {
    setJournal(sqliteJournal.entries.slice(0, AT));
    runSQLite();
    const db = open();
    const insert = db.prepare(
      "INSERT INTO net_worth_annual (id, year_end_date, gross_income, combined_agi, cash, taxes_paid, fi_target, fi_spending, portfolio_by_tax_location) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    insert.run(3, "2022-12-31", "0", "90000.00", "5.25", null, null, null, LOCATION); // prettier-ignore
    insert.run(7, "2023-12-31", "101000.50", "0", "0", "9000", "1500000", "todays_budget", LOCATION); // prettier-ignore
    db.close();
    const before = rows();

    setJournal(sqliteJournal.entries);
    runSQLite();
    expect(rows()).toEqual(before);
    // A second start changes nothing.
    runSQLite();
    expect(rows()).toEqual(before);

    const after = open();
    const add = (date: string) =>
      after
        .prepare(
          "INSERT INTO net_worth_annual (year_end_date, portfolio_by_tax_location) VALUES (?, ?)",
        )
        .run(date, LOCATION);
    add("2024-12-31");
    expect(
      after
        .prepare(
          "SELECT id, gross_income, combined_agi FROM net_worth_annual WHERE year_end_date = '2024-12-31'",
        )
        .get(),
    ).toEqual({ id: 8, gross_income: null, combined_agi: "0" });
    // One row a year, still.
    expect(() => add("2024-12-31")).toThrow(/UNIQUE/);
    after.close();
  });
});

describe("the unknown gross income tag in a restore", () => {
  it("is the same tag in both journals, with no converter", () => {
    expect(AT).toBeGreaterThan(0);
    expect(sqliteJournal.entries.map((e) => e.tag)).toEqual(TAGS);
    expect(tagConverters(TAGS[AT]!)).toEqual([]);
  });

  it("a backup from before the tag keeps each year's income, $0 included", () => {
    const years = [
      { id: 1, year_end_date: "2022-12-31", gross_income: "0.00" },
      { id: 2, year_end_date: "2023-12-31", gross_income: "101000.50" },
    ];
    const { tables } = transformBackupToCurrentSchema(
      { net_worth_annual: structuredClone(years) },
      TAGS[AT - 1]!,
      TAGS.at(-1)!,
    );
    expect(tables["net_worth_annual"]).toEqual(years);
  });

  it("a backup brings back an unknown income as unknown, and $0 as $0", async () => {
    const { db, rawDb, cleanup } = await createTestCaller();
    try {
      const incomes = () =>
        db
          .select({
            date: schema.netWorthAnnual.yearEndDate,
            income: schema.netWorthAnnual.grossIncome,
          })
          .from(schema.netWorthAnnual)
          .orderBy(schema.netWorthAnnual.yearEndDate)
          .all();
      const portfolioByTaxLocation = { retirement: {}, portfolio: {} };
      db.insert(schema.netWorthAnnual)
        .values([
          { yearEndDate: "2023-12-31", grossIncome: "0", portfolioByTaxLocation }, // prettier-ignore
          { yearEndDate: "2024-12-31", grossIncome: null, portfolioByTaxLocation }, // prettier-ignore
        ])
        .run();
      const saved = incomes();
      expect(saved.map((r) => r.income)).toEqual([expect.any(String), null]);
      const backup = JSON.parse(
        JSON.stringify(await exportBackup(rawDb, { asAdmin: true })),
      ) as Awaited<ReturnType<typeof exportBackup>>;
      db.delete(schema.netWorthAnnual).run();
      await importBackup(rawDb, backup, admin);
      expect(incomes()).toEqual(saved);
    } finally {
      cleanup();
    }
  });
});
