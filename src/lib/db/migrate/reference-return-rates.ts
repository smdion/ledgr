/**
 * The shipped growth rates (reference-data/return-rates.json, Money Guy's Wealth Multiplier),
 * seeded into an empty return rate table: a fresh install, an install whose table is empty, a
 * reset and a new demo schema. A table someone typed is never touched.
 */
import * as fs from "fs";
import * as path from "path";
import { isRow, parsedJson } from "./converter-rows";
import type { RefQuery, RefQuerySync } from "./reference-reconcile-core";

/** Where the shipped rates live (repo and image). */
export const RETURN_RATES_FILE = "reference-data/return-rates.json";

/** Highest rates file format this code reads. */
const RETURN_RATES_FORMAT_VERSION = 1;

/** The shipped breakpoints: a row's yearly rate applies from its age to the next row. */
export type ReturnRatesFile = {
  source: string;
  /** Who publishes the rates, and where: the screen names and links them. */
  sourceName: string;
  sourceUrl: string;
  rows: { age: number; rate: number }[];
};

/** Parse the rates file; throws on an unreadable format, an age that does not rise or a rate
 *  outside 0 to 1. */
export function parseReturnRates(text: string): ReturnRatesFile {
  const file = parsedJson(text);
  const fail = (why: string): never => {
    throw new Error(`${RETURN_RATES_FILE}: ${why}`);
  };
  if (!isRow(file)) return fail("is not an object");
  const version = file["formatVersion"];
  if (typeof version !== "number" || version > RETURN_RATES_FORMAT_VERSION)
    return fail(`format ${String(version)} is not one this app reads`);
  const source = file["source"];
  const sourceName = file["sourceName"];
  const sourceUrl = file["sourceUrl"];
  const list = file["rows"];
  if (typeof sourceName !== "string" || typeof sourceUrl !== "string")
    return fail("holds no sourceName or sourceUrl");
  if (typeof source !== "string" || !Array.isArray(list) || list.length === 0)
    return fail("holds no source or no rows");
  const rows: ReturnRatesFile["rows"] = [];
  const entries: readonly unknown[] = list;
  for (const entry of entries) {
    const age = isRow(entry) ? entry["age"] : undefined;
    const rate = isRow(entry) ? entry["rate"] : undefined;
    if (typeof age !== "number" || !Number.isInteger(age) || age < 0)
      return fail("holds an age that is not a whole number from 0");
    if (typeof rate !== "number" || !(rate >= 0 && rate <= 1))
      return fail("holds a rate outside 0 to 1");
    if (rows.length > 0 && age <= rows[rows.length - 1]!.age)
      return fail("holds an age that does not rise");
    rows.push({ age, rate });
  }
  return { source, sourceName, sourceUrl, rows };
}

/** The shipped rates, read from disk (the Docker image copies `reference-data/`). */
export function readReturnRatesFile(): ReturnRatesFile {
  return parseReturnRates(
    fs.readFileSync(path.resolve(RETURN_RATES_FILE), "utf-8"),
  );
}

type Rows = Record<string, unknown>[];
type Step = { sql: string; params: unknown[] };

/** The statements that fill an empty table, in order, each fed the rows the last one returned. */
function* seedSteps(file: ReturnRatesFile): Generator<Step, number, Rows> {
  const held = yield {
    sql: "SELECT 1 AS present FROM return_rate_table LIMIT 1",
    params: [],
  };
  if (held.length > 0) return 0;
  for (const { age, rate } of file.rows)
    yield {
      sql: "INSERT INTO return_rate_table (age, rate_of_return) VALUES (?, ?)",
      params: [age, rate.toFixed(6)],
    };
  return file.rows.length;
}

/** Fill the return rate table when it is empty (async driver); returns the rows inserted. */
export async function seedReturnRates(
  run: RefQuery,
  file: ReturnRatesFile,
): Promise<number> {
  const steps = seedSteps(file);
  let next = steps.next();
  while (!next.done)
    next = steps.next(await run(next.value.sql, next.value.params));
  return next.value;
}

/** Fill the return rate table when it is empty (sync driver). */
export function seedReturnRatesSync(
  run: RefQuerySync,
  file: ReturnRatesFile,
): number {
  const steps = seedSteps(file);
  let next = steps.next();
  while (!next.done) next = steps.next(run(next.value.sql, next.value.params));
  return next.value;
}
