/**
 * The shipped growth rule (reference-data/return-rates.json, Money Guy's Wealth Multiplier): a
 * yearly rate at a start age, sliding evenly to an end rate at the plan's retirement age. It is
 * what a household grows at while its return rate table is empty.
 */
import * as fs from "fs";
import * as path from "path";
import { isRow, parsedJson } from "./converter-rows";

/** Where the shipped rule lives (repo and image). */
export const RETURN_RATES_FILE = "reference-data/return-rates.json";

/** The rule file format this code reads. */
const RETURN_RATES_FORMAT_VERSION = 2;

/** The rule (`GrowthRule`, lib/pure/simulation/growth-rule.ts) with who publishes it, where, and
 *  the day it was read off a page that shows no date: the screen says them. */
export type ReturnRatesFile = {
  readOn: string;
  source: string;
  sourceName: string;
  sourceUrl: string;
  startAge: number;
  startRate: number;
  endRate: number;
};

const isRate = (v: unknown): v is number =>
  typeof v === "number" && v >= 0 && v <= 1;

/** Parse the rule file; throws on another format, a missing source or a rate outside 0 to 1. */
export function parseReturnRates(text: string): ReturnRatesFile {
  const file = parsedJson(text);
  const fail = (why: string): never => {
    throw new Error(`${RETURN_RATES_FILE}: ${why}`);
  };
  if (!isRow(file)) return fail("is not an object");
  const version = file["formatVersion"];
  if (version !== RETURN_RATES_FORMAT_VERSION)
    return fail(`format ${String(version)} is not one this app reads`);
  const { readOn, source, sourceName, sourceUrl } = file;
  const { startAge, startRate, endRate } = file;
  if (
    typeof readOn !== "string" ||
    typeof source !== "string" ||
    typeof sourceName !== "string" ||
    typeof sourceUrl !== "string"
  )
    return fail("holds no readOn, source, sourceName or sourceUrl");
  if (
    typeof startAge !== "number" ||
    !Number.isInteger(startAge) ||
    startAge < 0
  )
    return fail("holds a start age that is not a whole number from 0");
  if (!isRate(startRate) || !isRate(endRate))
    return fail("holds a rate outside 0 to 1");
  return {
    readOn,
    source,
    sourceName,
    sourceUrl,
    startAge,
    startRate,
    endRate,
  };
}

/** The shipped rule, read from disk (the Docker image copies `reference-data/`). */
export function readReturnRatesFile(): ReturnRatesFile {
  return parseReturnRates(
    fs.readFileSync(path.resolve(RETURN_RATES_FILE), "utf-8"),
  );
}
