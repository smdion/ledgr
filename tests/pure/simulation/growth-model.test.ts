import { describe, it, expect } from "vitest";
import {
  growthRatesView,
  mixIssueOf,
} from "@/lib/pure/simulation/growth-model";

const active = new Set([1, 2]);

describe("mixIssueOf", () => {
  it("is none for rows that add to 100% on active classes", () => {
    expect(
      mixIssueOf([{ age: 40, allocations: { 1: 0.6, 2: 0.4 } }], active),
    ).toBe("none");
  });
  it("accepts the rounding of a third stored at 6 decimals", () => {
    expect(
      mixIssueOf(
        [{ age: 40, allocations: { 1: 0.333333, 2: 0.333333, 3: 0.333333 } }],
        new Set([1, 2, 3]),
      ),
    ).toBe("none");
  });
  it("names no rows, a gone class and an age off 100%", () => {
    expect(mixIssueOf([], active)).toBe("no_rows");
    expect(
      mixIssueOf([{ age: 40, allocations: { 1: 0.5, 9: 0.5 } }], active),
    ).toBe("gone_class");
    expect(
      mixIssueOf(
        [
          { age: 40, allocations: { 1: 0.6, 2: 0.4 } },
          { age: 60, allocations: { 1: 0.4, 2: 0.4 } },
        ],
        active,
      ),
    ).toBe("off_100");
  });
});

describe("growthRatesView", () => {
  const table = [
    { age: 50, rate: 0.06 },
    { age: 30, rate: 0.08 },
  ];
  const mixRates = [
    { label: "Age 40", rate: 0.07 },
    { label: "Age 41", rate: 0.0695 },
  ];
  it("table: the steps in age order, both choices' rate today", () => {
    expect(
      growthRatesView({
        growth: "table",
        rateSource: "table",
        table,
        mixRates,
        currentAge: 40,
      }),
    ).toEqual({
      source: "table",
      rateSource: "table",
      shape: "step",
      now: { table: "0.080000", mix: "0.070000" },
      points: [
        { age: 30, rate: "0.080000" },
        { age: 50, rate: "0.060000" },
      ],
    });
  });
  it("mix: one rate a year from today's age", () => {
    const view = growthRatesView({
      growth: "mix",
      rateSource: "rule",
      table,
      mixRates,
      currentAge: 40.5,
    });
    expect(view.rateSource).toBe("rule");
    expect(view.shape).toBe("perAge");
    expect(view.points).toEqual([
      { age: 40, rate: "0.070000" },
      { age: 41, rate: "0.069500" },
    ]);
  });
  it("has no rate where a choice has none", () => {
    const view = growthRatesView({
      growth: "mix",
      rateSource: "table",
      table: [],
      mixRates: null,
      currentAge: 40,
    });
    expect(view.now).toEqual({ table: null, mix: null });
    expect(view.points).toEqual([]);
  });
});
