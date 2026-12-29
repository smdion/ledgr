/**
 * A Simulation of an early retiree whose only money is locked until 59½
 * draws it, pays the 10%, and fails only when the money runs out.
 */
import { describe, it, expect } from "vitest";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import {
  makeMCInput,
  HISTORICAL_CLASSES,
  make5050GlidePath,
} from "../../benchmarks/benchmark-helpers";
import { engineHousehold } from "../../fixtures/answer-key-household";

/** Single, born 1976, retired in 2026 with one Traditional IRA and nothing
 *  else, spending 40,000 a year through 2034 (age 58). */
function lockedOnly(traditionalIra: number): ProjectionInput {
  return engineHousehold({
    status: "Single",
    people: [{ birthYear: 1976 }],
    traditionalIra,
    spending: 40_000,
    endYear: 2034,
  });
}

const simulate = (input: ProjectionInput) =>
  calculateMonteCarlo(
    makeMCInput(input, {
      numTrials: 20,
      seed: 42,
      assetClasses: HISTORICAL_CLASSES,
      correlations: [{ classAId: 1, classBId: 3, correlation: -0.1 }],
      glidePath: make5050GlidePath(),
    }),
  );

describe("a Simulation of an early retiree with only locked money left", () => {
  it("draws it, pays the 10% every year, and does not fail while it lasts", () => {
    const result = simulate(lockedOnly(2_000_000));
    expect(result.successRate).toBe(1);
    const years = result.deterministicProjection.projectionByYear;
    expect(years.length).toBe(9);
    for (const year of years) {
      if (year.phase !== "decumulation")
        throw new Error(`${year.year} is not a retired year`);
      expect(year.totalWithdrawal).toBeGreaterThan(40_000);
      expect(year.penaltyCost).toBeCloseTo(0.1 * year.totalWithdrawal, 1);
    }
  }, 60_000);

  it("fails once the money runs out, as depleted", () => {
    // 100,000 can't fund nine years of 40,000 in any market.
    const result = simulate(lockedOnly(100_000));
    expect(result.successRate).toBe(0);
    expect(result.failureReasonRates).toEqual({ depleted: 1, shortfall: 0 });
  }, 60_000);
});
