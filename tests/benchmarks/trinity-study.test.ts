/**
 * Trinity Study Benchmark Tests
 *
 * Compares Monte Carlo success rates against the seminal Trinity Study
 * (Cooley, Hubbard, Walz 1998) and cFIREsim/FireCalc historical results.
 *
 * Key methodology differences vs historical-sequence tools:
 * - Our engine uses log-normal MC (not historical sequences)
 * - Log-normal has slightly different tail behavior
 *
 * The cases, their trials, results and the bounds each accepts live in
 * src/lib/config/validation-benchmarks.ts, which Methodology → Validation shows.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import { successRateCases } from "@/lib/config/validation-benchmarks";
import {
  makeTrinityInput,
  makeMCInput,
  HISTORICAL_CLASSES,
  STOCK_BOND_CORRELATIONS,
  make7525GlidePath,
  TRINITY_AS_OF,
  trinityHorizon,
  benchmarkMCInput,
  benchmarkRunName,
  expectSuccessRate,
} from "./benchmark-helpers";

// Thousands of trials a test: load-sensitive, so a timeout of its own
// (a timeout is "unknown", never a pass; CI lists it apart).
describe("Trinity Study — 4% rule validation", { timeout: 60_000 }, () => {
  describe("The horizon draws exactly its named years", () => {
    it.each([20, 30, 40])("%i whole draw years", (years) => {
      const first = TRINITY_AS_OF.getFullYear();
      const input =
        years === 30
          ? makeTrinityInput()
          : makeTrinityInput(trinityHorizon(years));
      const draws = calculateProjection(input).projectionByYear.flatMap((y) =>
        y.phase === "decumulation" && y.totalWithdrawal > 0 ? [y] : [],
      );

      expect(draws.map((y) => y.year)).toEqual(
        Array.from({ length: years }, (_, i) => first + i),
      );
      // Year 0 is as of January 1: a whole year, not a pro-rated one.
      expect(draws.map((y) => y.proRateFraction ?? 1)).toEqual(
        Array.from({ length: years }, () => 1),
      );
    });
  });

  describe("Trinity and cFIREsim-comparable cases", () => {
    it.each(successRateCases("trinity").map((c) => [benchmarkRunName(c), c]))(
      "%s",
      (_name, c) => {
        const result = calculateMonteCarlo(benchmarkMCInput(c));
        expectSuccessRate(result.successRate, c);
      },
    );
  });

  describe("Time horizon sensitivity", () => {
    it("20yr horizon has higher success than 30yr", () => {
      const engine20 = makeTrinityInput(trinityHorizon(20));
      const engine30 = makeTrinityInput(trinityHorizon(30));

      const mc20 = makeMCInput(engine20, {
        numTrials: 3000,
        seed: 42,
        assetClasses: HISTORICAL_CLASSES,
        correlations: STOCK_BOND_CORRELATIONS,
        glidePath: make7525GlidePath(),
      });
      const mc30 = makeMCInput(engine30, {
        numTrials: 3000,
        seed: 42,
        assetClasses: HISTORICAL_CLASSES,
        correlations: STOCK_BOND_CORRELATIONS,
        glidePath: make7525GlidePath(),
      });

      const result20 = calculateMonteCarlo(mc20);
      const result30 = calculateMonteCarlo(mc30);

      expect(result20.successRate).toBeGreaterThanOrEqual(result30.successRate);
    });

    it("40yr horizon has lower success than 30yr", () => {
      const engine30 = makeTrinityInput(trinityHorizon(30));
      const engine40 = makeTrinityInput(trinityHorizon(40));

      const mc30 = makeMCInput(engine30, {
        numTrials: 3000,
        seed: 42,
        assetClasses: HISTORICAL_CLASSES,
        correlations: STOCK_BOND_CORRELATIONS,
        glidePath: make7525GlidePath(),
      });
      const mc40 = makeMCInput(engine40, {
        numTrials: 3000,
        seed: 42,
        assetClasses: HISTORICAL_CLASSES,
        correlations: STOCK_BOND_CORRELATIONS,
        glidePath: make7525GlidePath(),
      });

      const result30 = calculateMonteCarlo(mc30);
      const result40 = calculateMonteCarlo(mc40);

      expect(result40.successRate).toBeLessThanOrEqual(result30.successRate);
    });
  });
});
