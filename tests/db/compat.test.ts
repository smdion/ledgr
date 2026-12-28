import { describe, it, expect, vi } from "vitest";

// We need to control dialect detection, so mock it
vi.mock("@/lib/db/dialect", () => ({
  isPostgres: vi.fn(() => false),
}));

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { PgDialect } from "drizzle-orm/pg-core";
import {
  SQLiteSyncDialect,
  integer,
  sqliteTable,
} from "drizzle-orm/sqlite-core";
import { openTestSqlite } from "../helpers/db-harness";
import { isPostgres } from "@/lib/db/dialect";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { decimalText } from "@/lib/db/sqlite-decimal";
import {
  countRows,
  excluded,
  moneySum,
  tableExistsSQL,
  listTablesSQL,
  validateColumns,
  tablesWithIdColumn,
} from "@/lib/db/compat";

const mockedIsPostgres = vi.mocked(isPostgres);

describe("tableExistsSQL", () => {
  it("SQLite: answers true for a real table and false for a missing one", () => {
    mockedIsPostgres.mockReturnValue(false);
    const db = drizzle(openTestSqlite());
    expect(db.get(tableExistsSQL("people"))).toEqual({ has_tables: 1 });
    expect(db.get(tableExistsSQL("no_such_table"))).toEqual({ has_tables: 0 });
  });

  it("PostgreSQL: asks information_schema with the name as a bound param", () => {
    mockedIsPostgres.mockReturnValue(true);
    const q = new PgDialect().sqlToQuery(tableExistsSQL("people"));
    expect(q.sql).toContain("information_schema.tables");
    expect(q.params).toEqual(["people"]);
  });
});

describe("listTablesSQL", () => {
  it("SQLite: lists app tables, sorted, without sqlite/drizzle internals", () => {
    mockedIsPostgres.mockReturnValue(false);
    const db = drizzle(openTestSqlite());
    const names = db
      .all<{ tablename: string }>(listTablesSQL())
      .map((r) => r.tablename);
    expect(names).toContain("people");
    expect(names).toEqual([...names].sort());
    expect(
      names.filter((n) => n.startsWith("sqlite_") || n.startsWith("__drizzle")),
    ).toEqual([]);
  });

  it("PostgreSQL: reads pg_tables for the public schema", () => {
    mockedIsPostgres.mockReturnValue(true);
    const q = new PgDialect().sqlToQuery(listTablesSQL());
    expect(q.sql).toMatch(/FROM pg_tables WHERE schemaname = 'public'/);
  });
});

describe("validateColumns", () => {
  it("does not throw for a real table with only real column names", () => {
    mockedIsPostgres.mockReturnValue(false);
    expect(() => validateColumns("people", ["id", "name"])).not.toThrow();
  });

  it("throws for an unknown column on a real table", () => {
    mockedIsPostgres.mockReturnValue(false);
    expect(() =>
      validateColumns("people", ["id", "definitely_not_a_real_column"]),
    ).toThrow(/Invalid column/);
  });

  it("throws for an unknown table", () => {
    mockedIsPostgres.mockReturnValue(false);
    expect(() =>
      validateColumns("definitely_not_a_real_table", ["id"]),
    ).toThrow(/Unknown table/);
  });
});

describe("tablesWithIdColumn", () => {
  it("leaves out tables keyed by something other than an id", () => {
    mockedIsPostgres.mockReturnValue(false);
    expect(tablesWithIdColumn(["people", "asset_class_buckets"])).toEqual([
      "people",
    ]);
  });
});

describe("excluded", () => {
  it("names the proposed row's column, quoted, on both dialects", () => {
    const column = sqliteSchema.marketCloses.divCash;
    const expected = 'excluded."div_cash"';
    expect(new PgDialect().sqlToQuery(excluded(column)).sql).toBe(expected);
    expect(new SQLiteSyncDialect().sqlToQuery(excluded(column)).sql).toBe(
      expected,
    );
  });
});

describe("moneySum", () => {
  // RULES § Data and installs 1: a database sum of a money column is exact to
  // the cent, though SQLite's sum() reads decimal text as floats.
  const moneyRows = sqliteTable("money_sum_rows", {
    group: integer("group_id").notNull(),
    amount: decimalText("amount").notNull(),
  });
  const ROWS: [number, string][] = [
    [1, "0.1"],
    [1, "0.2"],
    [2, "-0.1"],
    [2, "-0.2"],
    [3, "1500000.10"],
    [3, "2500000.20"],
    [4, "0.29"],
    [4, "0.58"],
  ];

  function seeded() {
    mockedIsPostgres.mockReturnValue(false);
    const sqlite = openTestSqlite();
    sqlite.exec(
      "CREATE TABLE money_sum_rows (group_id integer NOT NULL, amount text NOT NULL)",
    );
    const db = drizzle(sqlite);
    db.insert(moneyRows)
      .values(ROWS.map(([group, amount]) => ({ group, amount })))
      .run();
    return db;
  }

  it("sums whole cents exactly on SQLite, negatives included, where sum() misses", () => {
    const db = seeded();
    const totals = (total: ReturnType<typeof moneySum>) =>
      db
        .select({ group: moneyRows.group, total })
        .from(moneyRows)
        .groupBy(moneyRows.group)
        .orderBy(moneyRows.group)
        .all()
        .map((r) => [r.group, Number(r.total)]);
    expect(totals(moneySum(moneyRows.amount))).toEqual([
      [1, 0.3],
      [2, -0.3],
      [3, 4_000_000.3],
      [4, 0.87],
    ]);
    // The control: a plain sum() of the same text misses the cents.
    expect(totals(sql<number>`sum(${moneyRows.amount})`)[0]).toEqual([
      1, 0.30000000000000004,
    ]);
  });

  it("is null with no rows, never $0", () => {
    const db = seeded();
    const [row] = db
      .select({ total: moneySum(moneyRows.amount) })
      .from(moneyRows)
      .where(eq(moneyRows.group, 99))
      .all();
    expect(row!.total).toBeNull();
  });
});

describe("countRows", () => {
  it("reads PostgreSQL's bigint text and SQLite's number alike", () => {
    expect(countRows([{ count: "12" }])).toBe(12);
    expect(countRows([{ count: 0 }])).toBe(0);
  });

  it("throws when a count(*) query returns no row", () => {
    expect(() => countRows([])).toThrow(/no row/);
  });
});
