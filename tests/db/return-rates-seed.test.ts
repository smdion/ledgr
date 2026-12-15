/**
 * The shipped growth rates (reference-data/return-rates.json, Money Guy's Wealth Multiplier):
 * 10% a year from age 20, 0.1 point lower each year of age, 5.5% at 65 and after, and 10% below
 * 20. Seeded only into an empty return rate table; a table someone typed is kept.
 */
import { describe, it, expect } from "vitest";
import { openTestSqlite } from "../helpers/db-harness";
import {
  parseReturnRates,
  readReturnRatesFile,
  seedReturnRatesSync,
} from "@/lib/db/migrate/reference-return-rates";
import { returnRateAtAge } from "@/lib/pure/simulation/return-rate-breakpoints";

type Db = ReturnType<typeof openTestSqlite>;

const seed = (db: Db) =>
  seedReturnRatesSync((text, params) => {
    const stmt = db.prepare(text);
    if (stmt.reader) return stmt.all(...params) as Record<string, unknown>[];
    stmt.run(...params);
    return [];
  }, readReturnRatesFile());

const table = (db: Db) =>
  db
    .prepare("SELECT age, rate_of_return FROM return_rate_table ORDER BY age")
    .all() as { age: number; rate_of_return: string }[];

describe("the shipped growth rates", () => {
  const pairs = readReturnRatesFile().rows.map(
    ({ age, rate }) => [age, rate] as const,
  );

  it("follow the Wealth Multiplier as yearly rates, with no conversion", () => {
    for (const age of [0, 5, 19, 20])
      expect(returnRateAtAge(pairs, age)).toBe(0.1);
    for (let age = 20; age <= 65; age++)
      expect(returnRateAtAge(pairs, age)).toBeCloseTo(
        0.1 - (age - 20) / 1000,
        9,
      );
    for (const age of [65, 66, 90, 110])
      expect(returnRateAtAge(pairs, age)).toBe(0.055);
  });

  it("name their source", () => {
    const shipped = readReturnRatesFile();
    expect(shipped.source).toContain("moneyguy.com/tool/wealth-multiplier");
    expect(shipped.sourceUrl).toBe(
      "https://moneyguy.com/tool/wealth-multiplier/",
    );
  });

  it("go into an empty table, once", () => {
    const db = openTestSqlite();
    db.prepare("DELETE FROM return_rate_table").run();
    expect(seed(db)).toBe(pairs.length);
    const rows = table(db);
    expect(rows).toHaveLength(pairs.length);
    expect(rows[0]).toEqual({ age: 0, rate_of_return: "0.100000" });
    expect(rows.at(-1)).toEqual({ age: 65, rate_of_return: "0.055000" });
    expect(seed(db)).toBe(0);
    expect(table(db)).toEqual(rows);
  });

  it("leave a table someone typed as it is", () => {
    const db = openTestSqlite();
    db.prepare("DELETE FROM return_rate_table").run();
    db.prepare(
      "INSERT INTO return_rate_table (age, rate_of_return) VALUES (30, '0.070000')",
    ).run();
    expect(seed(db)).toBe(0);
    expect(table(db)).toEqual([{ age: 30, rate_of_return: "0.070000" }]);
  });
});

describe("reading the rates file", () => {
  const named = { source: "invented", sourceName: "A", sourceUrl: "https://a" };
  const file = (rows: unknown, formatVersion: unknown = 1) =>
    JSON.stringify({ formatVersion, ...named, rows });

  it("reads a file that names its source", () => {
    expect(parseReturnRates(file([{ age: 0, rate: 0.1 }]))).toEqual({
      ...named,
      rows: [{ age: 0, rate: 0.1 }],
    });
  });

  it.each([
    ["not JSON", "nope"],
    [
      "no source link",
      JSON.stringify({
        formatVersion: 1,
        source: "invented",
        sourceName: "A",
        rows: [{ age: 0, rate: 0.1 }],
      }),
    ],
    ["a newer format", file([{ age: 0, rate: 0.1 }], 2)],
    ["no rows", file([])],
    [
      "an age that does not rise",
      file([
        { age: 5, rate: 0.1 },
        { age: 5, rate: 0.09 },
      ]),
    ],
    ["a rate over 100%", file([{ age: 0, rate: 1.5 }])],
    ["an age below 0", file([{ age: -1, rate: 0.1 }])],
  ])("refuses %s", (_, text) => {
    expect(() => parseReturnRates(text)).toThrow();
  });
});
