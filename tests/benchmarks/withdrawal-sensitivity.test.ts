/**
 * Withdrawal Rate Sensitivity Tests
 *
 * Validates that success rates respond correctly to changes in withdrawal rate
 * and time horizon, and documents the sensitivity curve. The grids run from
 * the sensitivity cases of src/lib/config/validation-benchmarks.ts, and each
 * case's bound is asserted at its grid point.
 */
import { describe, it, expect } from "vitest";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import {
  successRateCases,
  type BenchmarkRun,
  type SuccessRateCase,
} from "@/lib/config/validation-benchmarks";
import {
  benchmarkMCInput,
  benchmarkRunName,
  expectWithin,
} from "./benchmark-helpers";

const successRate = (run: BenchmarkRun) =>
  calculateMonteCarlo(benchmarkMCInput(run)).successRate;

const named = (cases: readonly SuccessRateCase[]) =>
  cases.map((c) => [benchmarkRunName(c), c] as const);

describe("Withdrawal rate sensitivity", () => {
  describe("SWR sweep — monotonically decreasing success rates", () => {
    const cases = successRateCases("sensitivityRate");
    const swrRates = [0.03, 0.035, 0.04, 0.045, 0.05, 0.055, 0.06];
    const results = swrRates.map((swr) => ({
      swr,
      successRate: successRate({ ...cases[0]!, withdrawalRate: swr }),
    }));

    it("success rates are monotonically non-increasing as SWR increases", () => {
      for (let i = 1; i < results.length; i++) {
        expect(
          results[i]!.successRate,
          `SWR ${results[i]!.swr * 100}% should have ≤ success than ${results[i - 1]!.swr * 100}%`,
        ).toBeLessThanOrEqual(results[i - 1]!.successRate + 0.01); // 1pp tolerance for MC noise
      }
    });

    it.each(named(cases))("%s", (_name, c) => {
      const point = results.find((r) => r.swr === c.withdrawalRate);
      expect(point, "each case is a grid point").toBeDefined();
      expectWithin(point!.successRate, c.accepts);
    });

    it("documents the full SWR sensitivity curve", () => {
      console.table(
        results.map((r) => ({
          "SWR (%)": (r.swr * 100).toFixed(1),
          "Success Rate (%)": (r.successRate * 100).toFixed(1),
        })),
      );
    });
  });

  describe("Time horizon sweep — monotonically decreasing success rates", () => {
    const cases = successRateCases("sensitivityYears");
    const horizons = [20, 25, 30, 35, 40];
    const results = horizons.map((years) => ({
      years,
      successRate: successRate({ ...cases[0]!, years }),
    }));

    it("success rates are monotonically non-increasing as horizon lengthens", () => {
      for (let i = 1; i < results.length; i++) {
        expect(
          results[i]!.successRate,
          `${results[i]!.years}yr should have ≤ success than ${results[i - 1]!.years}yr`,
        ).toBeLessThanOrEqual(results[i - 1]!.successRate + 0.01);
      }
    });

    it.each(named(cases))("%s", (_name, c) => {
      const point = results.find((r) => r.years === c.years);
      expect(point, "each case is a grid point").toBeDefined();
      expectWithin(point!.successRate, c.accepts);
    });

    it("documents the full horizon sensitivity curve", () => {
      console.table(
        results.map((r) => ({
          Horizon: `${r.years}yr`,
          "Success Rate (%)": (r.successRate * 100).toFixed(1),
        })),
      );
    });
  });
});
