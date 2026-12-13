/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import { describe, it, expect } from "vitest";
import {
  firstSpendingYear,
  spendingYears,
} from "@/lib/pure/retirement/spending-years";

const rows = [
  { phase: "accumulation", year: 2026 },
  { phase: "decumulation", year: 2027, proRateFraction: 0 },
  { phase: "decumulation", year: 2028, proRateFraction: 1 },
  { phase: "decumulation", year: 2029 },
] as unknown as Parameters<typeof spendingYears>[0];

describe("spending years", () => {
  it("are the retired years with a share of the year left", () => {
    expect(spendingYears(rows).map((y) => y.year)).toEqual([2028, 2029]);
    expect(firstSpendingYear(rows)?.year).toBe(2028);
  });
});
