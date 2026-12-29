import { describe, expect, it } from "vitest";
import {
  glidePathRowsSchema,
  profileGrowthModelSchema,
  saveCustomGlidePathInputSchema,
  systemGlidePathKeySchema,
} from "@/lib/config/growth-model.schema";

const row = (age: number, shares: number[]) => ({
  age,
  allocations: shares.map((share, i) => ({ assetClassId: i + 1, share })),
});

describe("growth model contract", () => {
  it("accepts rows that each add up to 100%, thirds as stored included", () => {
    expect(
      glidePathRowsSchema.safeParse([
        row(30, [0.6, 0.3, 0.1]),
        row(65, [0.33, 0.33, 0.34]),
        row(70, [0.333333, 0.333333, 0.333333]),
      ]).success,
    ).toBe(true);
  });

  it("refuses a row off 100%, a repeated age and a repeated class", () => {
    expect(glidePathRowsSchema.safeParse([row(30, [0.6, 0.3])]).success).toBe(
      false,
    );
    expect(
      glidePathRowsSchema.safeParse([row(30, [1]), row(30, [1])]).success,
    ).toBe(false);
    expect(
      glidePathRowsSchema.safeParse([
        {
          age: 30,
          allocations: [
            { assetClassId: 1, share: 0.5 },
            { assetClassId: 1, share: 0.5 },
          ],
        },
      ]).success,
    ).toBe(false);
  });

  it("refuses shares and ages out of range", () => {
    expect(glidePathRowsSchema.safeParse([row(30, [1.1, -0.1])]).success).toBe(
      false,
    );
    expect(glidePathRowsSchema.safeParse([row(130, [1])]).success).toBe(false);
  });

  it("refuses an empty Custom save", () => {
    expect(
      saveCustomGlidePathInputSchema.safeParse({
        retirementProfileId: 1,
        rows: [],
      }).success,
    ).toBe(false);
  });

  it("reads stored data leniently", () => {
    const model = profileGrowthModelSchema.safeParse({
      retirementProfileId: 1,
      growthChoice: "custom",
      assetClasses: [{ id: 1, name: "Stocks", isActive: true }],
      rows: [{ age: 130, allocations: [{ assetClassId: 9, share: 1.2 }] }],
      customRows: null,
      source: null,
      limitedAges: null,
      stocksNowPercent: null,
      mixIssue: "off_100",
      rates: [],
      notes: [
        'This profile\'s return source "newer" is not one this version knows',
      ],
      revision: "r1",
      returns: { source: "forecast", unusedBecause: "ownRates" },
    });
    expect(model.success).toBe(true);
  });

  it("names the three system paths, never Custom", () => {
    expect(systemGlidePathKeySchema.options).toEqual([
      "aggressive",
      "default",
      "conservative",
    ]);
  });
});
