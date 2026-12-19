/**
 * The shipped growth rule (reference-data/return-rates.json, Money Guy's Wealth Multiplier):
 * 10% a year at 20, sliding evenly to 5.5% at the plan's retirement age, 10% below 20.
 */
import { describe, it, expect } from "vitest";
import {
  parseReturnRates,
  readReturnRatesFile,
} from "@/lib/db/migrate/reference-return-rates";

describe("the shipped growth rule", () => {
  it("is the Wealth Multiplier's 10% at 20 to 5.5%, as yearly rates", () => {
    expect(readReturnRatesFile()).toMatchObject({
      startAge: 20,
      startRate: 0.1,
      endRate: 0.055,
    });
  });

  it("names its source", () => {
    const shipped = readReturnRatesFile();
    expect(shipped.source).toContain("moneyguy.com/tool/wealth-multiplier");
    expect(shipped.sourceUrl).toBe(
      "https://moneyguy.com/tool/wealth-multiplier/",
    );
  });
});

describe("reading the rule file", () => {
  const named = {
    readOn: "January 1, 2026",
    source: "invented",
    sourceName: "A",
    sourceUrl: "https://a",
  };
  const rule = { startAge: 20, startRate: 0.1, endRate: 0.055 };
  const file = (fields: Record<string, unknown>, formatVersion: unknown = 2) =>
    JSON.stringify({ formatVersion, ...named, ...rule, ...fields });

  it("reads a file that names its source", () => {
    expect(parseReturnRates(file({}))).toEqual({ ...named, ...rule });
  });

  it.each([
    ["not JSON", "nope"],
    ["no source link", file({ sourceUrl: undefined })],
    ["no day it was read", file({ readOn: undefined })],
    ["the older table format", file({}, 1)],
    ["a newer format", file({}, 3)],
    ["a start age below 0", file({ startAge: -1 })],
    ["a start age that is not whole", file({ startAge: 20.5 })],
    ["a rate over 100%", file({ startRate: 1.5 })],
    ["a rate below 0", file({ endRate: -0.01 })],
    ["no end rate", file({ endRate: undefined })],
  ])("refuses %s", (_, text) => {
    expect(() => parseReturnRates(text)).toThrow();
  });
});
