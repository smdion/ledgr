import { describe, expect, it } from "vitest";
import {
  glidePathRowsSchema,
  profileGrowthModelSchema,
  saveCustomGlidePathInputSchema,
  saveTypedRatesInputSchema,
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
      customStart: [],
      typedRates: { rows: [{ age: 0, rate: "7" }], usedBy: 0, revision: "t" },
      needRows: ["custom"],
      source: null,
      limitedAges: null,
      stocksNowPercent: null,
      mixIssue: "off_100",
      rates: [],
      notes: [
        'This profile\'s return source "newer" is not one this version knows',
      ],
      revision: "r1",
      returns: { source: "forecast", unusedBecause: "moneyGuy" },
    });
    expect(model.success).toBe(true);
  });

  it("typed rates: fractions with one row per age, and at least one row", () => {
    const accepts = (...rows: { age: number; rate: string }[]) =>
      saveTypedRatesInputSchema.safeParse({ retirementProfileId: 1, rows })
        .success;
    expect(accepts({ age: 0, rate: "0.07" }, { age: 65, rate: "-0.01" })).toBe(
      true,
    );
    expect(accepts()).toBe(false);
    expect(accepts({ age: 40, rate: "0.07" }, { age: 40, rate: "0.05" })).toBe(
      false,
    );
    for (const rate of ["7", "", "0.0700001"])
      expect(accepts({ age: 40, rate }), `rate "${rate}"`).toBe(false);
    expect(accepts({ age: 121, rate: "0.07" })).toBe(false);
  });

  it("names the three system paths, never Custom", () => {
    expect(systemGlidePathKeySchema.options).toEqual([
      "aggressive",
      "default",
      "conservative",
    ]);
  });
});
