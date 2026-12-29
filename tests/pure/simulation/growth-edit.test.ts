import { describe, expect, it } from "vitest";
import {
  refusedMixClasses,
  storedMixRows,
  wireMix,
} from "@/lib/pure/simulation/growth-edit";

const row = (age: number, ...shares: [number, number][]) => ({
  age,
  allocations: shares.map(([assetClassId, share]) => ({ assetClassId, share })),
});

describe("growth model edits", () => {
  it("wireMix sorts ages and each age's classes", () => {
    expect(
      wireMix([
        { age: 60, allocations: { 2: 0.5, 1: 0.5 } },
        { age: 30, allocations: { 1: 0.9, 2: 0.1 } },
      ]),
    ).toEqual([row(30, [1, 0.9], [2, 0.1]), row(60, [1, 0.5], [2, 0.5])]);
  });

  it("storedMixRows writes one row per class at the column's 6 decimals", () => {
    expect(storedMixRows([row(40, [1, 1 / 3], [2, 2 / 3])])).toEqual([
      { age: 40, assetClassId: 1, allocation: "0.333333" },
      { age: 40, assetClassId: 2, allocation: "0.666667" },
    ]);
  });

  it("refusedMixClasses wants exactly the active classes at every age", () => {
    const active = new Set([1, 2]);
    expect(refusedMixClasses([row(40, [1, 0.6], [2, 0.4])], active)).toBe(null);
    expect(refusedMixClasses([row(40, [1, 1])], active)).toBe(
      "Age 40 must list every active asset class",
    );
    expect(
      refusedMixClasses([row(50, [1, 0.5], [2, 0.4], [9, 0.1])], active),
    ).toBe("Age 50 names an asset class that doesn't exist or is turned off");
  });
});
