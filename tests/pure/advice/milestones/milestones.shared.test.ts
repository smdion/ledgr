import { describe, it, expect } from "vitest";
import {
  firstReachedYear,
  incomeMultipleTarget,
  inflateTarget,
  projectedFiYear,
} from "@/lib/pure/advice/milestones/milestones.shared";
import {
  FIDELITY_CHECKPOINTS,
  MONEY_GUY_CHECKPOINTS,
} from "@/lib/config/milestones";
import { makeYear } from "../../../fixtures/milestones";

describe("incomeMultipleTarget", () => {
  it("glides from 0× at 22 through Money Guy's checkpoints", () => {
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 22)).toBe(0);
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 26)).toBeCloseTo(0.5);
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 30)).toBe(1);
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 35)).toBeCloseTo(2);
    // Money Guy, "Net worth by age, 2025 edition": 6.5× at 50
    // (answer-key household/C118).
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 50)).toBeCloseTo(6.5);
    expect(incomeMultipleTarget(MONEY_GUY_CHECKPOINTS, 70)).toBe(20);
  });

  it("reads Fidelity's table the same way", () => {
    expect(incomeMultipleTarget(FIDELITY_CHECKPOINTS, 40)).toBe(3);
    expect(incomeMultipleTarget(FIDELITY_CHECKPOINTS, 63.5)).toBeCloseTo(9);
    expect(incomeMultipleTarget(FIDELITY_CHECKPOINTS, 18)).toBe(0);
  });
});

describe("projectedFiYear", () => {
  /** Balances growing at `rate`, seen from the last day of 2026. */
  const projection = (rate: number, annualInflation: number) => ({
    years: Array.from({ length: 30 }, (_, i) => ({
      year: 2026 + i,
      age: 40 + i,
      liquid: 1_400_000 * Math.pow(1 + rate, i),
      salary: null,
      contributions: null,
    })),
    prices: { planStart: { year: 2026, yearShareLeft: 0 }, annualInflation },
  });

  it("finds the first future year the projection covers the FI number", () => {
    expect(projectedFiYear(projection(0.02, 0), 1_500_000)).toEqual({
      year: 2030,
      age: 44,
    });
  });

  it("grows the FI number with inflation, since the projection is nominal", () => {
    // 2% growth never catches a target growing 3% a year.
    expect(projectedFiYear(projection(0.02, 0.03), 1_500_000)).toBeNull();
  });

  it("grows the FI number at the plan's rate", () => {
    // 25% growth from $1.4M passes $1.5M grown 20% a year in 2028 ($2.1875M vs $2.16M).
    expect(projectedFiYear(projection(0.25, 0.2), 1_500_000)).toEqual({
      year: 2028,
      age: 42,
    });
  });

  it("returns null without an FI number", () => {
    expect(projectedFiYear(projection(0.05, 0.03), 0)).toBeNull();
  });
});

describe("history helpers", () => {
  it("firstReachedYear can leave out the still-accruing current year", () => {
    const years = [
      makeYear({ year: 2025, isCurrent: false, liquid: 90_000 }),
      makeYear({ year: 2026, isCurrent: true, liquid: 120_000 }),
    ];
    expect(firstReachedYear(years, (y) => y.liquid >= 100_000)).toBe(2026);
    expect(
      firstReachedYear(years, (y) => y.liquid >= 100_000, false),
    ).toBeNull();
  });

  it("inflateTarget compounds between years", () => {
    expect(inflateTarget(100, 2026, 2028, 0.1)).toBeCloseTo(121);
    expect(inflateTarget(100, 2026, 2025, 0.1)).toBeCloseTo(90.909, 2);
  });
});
