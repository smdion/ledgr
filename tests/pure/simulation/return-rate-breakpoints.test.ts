import { describe, it, expect } from "vitest";
import {
  averageRateOverAges,
  redundantReturnRateIds,
  returnRateAtAge,
} from "@/lib/pure/simulation/return-rate-breakpoints";

describe("averageRateOverAges", () => {
  const breakpoints: [number, number][] = [
    [30, 0.08],
    [32, 0.06],
  ];

  it("averages the rate in effect at each age, both ends included", () => {
    // Ages 30, 31 at 8%; 32, 33 at 6%.
    expect(averageRateOverAges(breakpoints, 30, 33)).toBeCloseTo(0.07, 10);
  });

  it("leaves out ages below the first breakpoint", () => {
    // 28 and 29 have no rate; 30 at 8%, 32 at 6% → (0.08 + 0.08 + 0.06) / 3.
    expect(averageRateOverAges(breakpoints, 28, 32)).toBeCloseTo(0.22 / 3, 10);
  });

  it("is null when no age has a rate", () => {
    expect(averageRateOverAges(breakpoints, 20, 25)).toBeNull();
    expect(averageRateOverAges([], 30, 40)).toBeNull();
  });

  it("reads one age when the range is a single year", () => {
    expect(averageRateOverAges(breakpoints, 32, 32)).toBe(0.06);
  });
});

describe("redundantReturnRateIds", () => {
  it("returns rows that repeat the previous breakpoint's rate", () => {
    const rows = [
      { id: 3, age: 66, rateOfReturn: "0.055000" },
      { id: 1, age: 64, rateOfReturn: "0.056" },
      { id: 2, age: 65, rateOfReturn: "0.055" },
      { id: 4, age: 67, rateOfReturn: 0.055 },
      { id: 5, age: 68, rateOfReturn: "0.06" },
    ];
    expect(redundantReturnRateIds(rows)).toEqual([3, 4]);
  });

  it("keeps the first row and an empty table alone", () => {
    expect(redundantReturnRateIds([])).toEqual([]);
    expect(
      redundantReturnRateIds([{ id: 1, age: 20, rateOfReturn: "0.1" }]),
    ).toEqual([]);
  });
});

describe("returnRateAtAge", () => {
  const map = new Map([
    [65, 0.05],
    [20, 0.1],
    [40, 0.08],
  ]);
  it("takes the highest breakpoint at or below the age, in any order", () => {
    expect(returnRateAtAge(map, 20)).toBe(0.1);
    expect(returnRateAtAge(map, 39)).toBe(0.1);
    expect(returnRateAtAge(map, 40)).toBe(0.08);
    expect(returnRateAtAge(map, 104)).toBe(0.05);
  });
  it("is null below the first breakpoint", () => {
    expect(returnRateAtAge(map, 19)).toBeNull();
    expect(returnRateAtAge([], 30)).toBeNull();
  });
});
