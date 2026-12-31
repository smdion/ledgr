/** Which stored year's rate table a tax year reads. The tax on it is worked by hand in
 *  `answer-key-tax-rates.test.ts` (TAX-04). */
import { describe, expect, it } from "vitest";
import { rateTableFor } from "@/lib/pure/tax/rate-tables";

const table = (rate: number) => [{ threshold: 0, baseTax: 0, rate }];
const tables = { 2025: { MFJ: table(0.25) }, 2027: { MFJ: table(0.27) } };

describe("rateTableFor", () => {
  it.each([
    ["its own", 2025, 0.25],
    ["a year added by hand: the newest one before it", 2026, 0.25],
    ["a year after every table: the newest", 2030, 0.27],
    ["a year before every table: the oldest", 2020, 0.25],
  ])("reads %s", (_name, year, rate) => {
    expect(rateTableFor(tables, year, "MFJ")).toEqual(table(rate));
  });

  it("is missing when no year has one, or not for the status", () => {
    expect(rateTableFor({}, 2026, "MFJ")).toBeUndefined();
    expect(rateTableFor(tables, 2027, "HOH")).toBeUndefined();
  });
});
