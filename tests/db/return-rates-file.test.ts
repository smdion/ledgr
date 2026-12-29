/**
 * The shipped growth rule (reference-data/return-rates.json, Money Guy's Know Your Number): 10% a
 * year for a plan started at 20 or younger, 0.1 point lower for each year of age, 5.5% at 65.
 */
import { describe, it, expect } from "vitest";
import {
  parseReturnRates,
  readReturnRatesFile,
} from "@/lib/db/migrate/reference-return-rates";

describe("the shipped growth rule", () => {
  it("is Know Your Number's 10% at 20 to 5.5% at 65", () => {
    expect(readReturnRatesFile()).toMatchObject({
      startAge: 20,
      startRate: 0.1,
      endAge: 65,
      endRate: 0.055,
    });
  });

  it("names its source", () => {
    const shipped = readReturnRatesFile();
    expect(shipped.source).toContain("Money Guy Know Your Number");
    expect(shipped.sourceUrl).toBe(
      "https://learn.moneyguy.com/know-your-number-course",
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
  const rule = { startAge: 20, startRate: 0.1, endAge: 65, endRate: 0.055 };
  const file = (fields: Record<string, unknown>, formatVersion: unknown = 3) =>
    JSON.stringify({ formatVersion, ...named, ...rule, ...fields });

  it("reads a file that names its source", () => {
    expect(parseReturnRates(file({}))).toEqual({ ...named, ...rule });
  });

  it.each([
    ["not JSON", "nope"],
    ["no source link", file({ sourceUrl: undefined })],
    ["no day it was read", file({ readOn: undefined })],
    ["an older format", file({}, 2)],
    ["a newer format", file({}, 4)],
    ["a start age below 0", file({ startAge: -1 })],
    ["a start age that is not whole", file({ startAge: 20.5 })],
    ["no end age", file({ endAge: undefined })],
    ["an end age at the start age", file({ endAge: 20 })],
    ["a rate over 100%", file({ startRate: 1.5 })],
    ["a rate below 0", file({ endRate: -0.01 })],
    ["no end rate", file({ endRate: undefined })],
  ])("refuses %s", (_, text) => {
    expect(() => parseReturnRates(text)).toThrow();
  });
});
