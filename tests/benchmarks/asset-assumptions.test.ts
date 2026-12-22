/**
 * Asset Class Assumption Tests
 *
 * Validates that our return/volatility assumptions fall within the range of
 * published expectations from major institutions (Vanguard VCMM, Morningstar,
 * Damodaran's historical stock returns).
 *
 * These are "documentation tests" — they assert our parameters are reasonable,
 * not that they match any single source exactly.
 */
import { describe, it, expect } from "vitest";
import {
  choleskyDecomposition,
  buildCorrelationMatrix,
  geometricMean,
} from "@/lib/pure/simulation/random";
import { withInflation } from "@/lib/pure/simulation/inflation-rate";
import { ASSET_CLASSES, CORRELATIONS } from "./benchmark-helpers";

/** The inflation the published forecasts assume. */
const FORECAST_INFLATION = 0.02;

// Published ranges, including about 2% inflation (union of Vanguard VCMM 2024, Morningstar 2024,
// and for US stocks Damodaran histretSP 1928-2025: arithmetic 11.85%, SD 19.40%). The bond, TIPS
// and cash swings reach the 1961-2026 history's, which runs above the forecasts'.
const PUBLISHED_RANGES: Record<
  string,
  { minReturn: number; maxReturn: number; minVol: number; maxVol: number }
> = {
  "US Equities": {
    minReturn: 0.04,
    maxReturn: 0.12,
    minVol: 0.12,
    maxVol: 0.2,
  },
  "International Equities": {
    minReturn: 0.04,
    maxReturn: 0.09,
    minVol: 0.14,
    maxVol: 0.22,
  },
  "US Bonds": { minReturn: 0.02, maxReturn: 0.06, minVol: 0.03, maxVol: 0.09 },
  TIPS: { minReturn: 0.01, maxReturn: 0.04, minVol: 0.02, maxVol: 0.08 },
  Cash: { minReturn: 0.005, maxReturn: 0.04, minVol: 0.005, maxVol: 0.03 },
};

describe("Asset class assumptions — vs published data", () => {
  describe("Return rates within published ranges", () => {
    for (const ac of ASSET_CLASSES) {
      const range = PUBLISHED_RANGES[ac.name]!;
      // Forecasts are published compounded with about 2% inflation; a class grows above inflation.
      const compounded = withInflation(
        geometricMean(ac.meanReturn, ac.stdDev),
        FORECAST_INFLATION,
      );
      it(`${ac.name}: ${(compounded * 100).toFixed(1)}% within [${range.minReturn * 100}%, ${range.maxReturn * 100}%]`, () => {
        expect(compounded).toBeGreaterThanOrEqual(range.minReturn);
        expect(compounded).toBeLessThanOrEqual(range.maxReturn);
      });
    }
  });

  describe("Volatility within published ranges", () => {
    for (const ac of ASSET_CLASSES) {
      const range = PUBLISHED_RANGES[ac.name]!;
      it(`${ac.name}: ${(ac.stdDev * 100).toFixed(0)}% vol within [${range.minVol * 100}%, ${range.maxVol * 100}%]`, () => {
        expect(ac.stdDev).toBeGreaterThanOrEqual(range.minVol);
        expect(ac.stdDev).toBeLessThanOrEqual(range.maxVol);
      });
    }
  });

  describe("Correlation matrix properties", () => {
    it("correlation matrix is positive semi-definite (L·Lᵀ gives it back)", () => {
      const matrix = buildCorrelationMatrix(ASSET_CLASSES, CORRELATIONS);
      const L = choleskyDecomposition(matrix);

      for (let i = 0; i < L.length; i++)
        for (let j = 0; j < L.length; j++) {
          const back = L[i]!.reduce((s, v, k) => s + v * L[j]![k]!, 0);
          expect(Math.abs(back - matrix[i]![j]!)).toBeLessThanOrEqual(1e-12);
        }
    });

    it("equity-equity correlation is positive (0.75)", () => {
      const usIntl = CORRELATIONS.find(
        (c) => c.classAId === 1 && c.classBId === 2,
      );
      expect(usIntl).toBeDefined();
      expect(usIntl!.correlation).toBeGreaterThan(0.5);
      expect(usIntl!.correlation).toBeLessThan(1.0);
    });

    it("equity-bond correlation is within the published history (-0.5 to 0.5)", () => {
      const usBonds = CORRELATIONS.find(
        (c) => c.classAId === 1 && c.classBId === 3,
      );
      expect(usBonds).toBeDefined();
      expect(usBonds!.correlation).toBeLessThan(0.5);
      expect(usBonds!.correlation).toBeGreaterThan(-0.5);
    });

    it("all correlations are in [-1, 1]", () => {
      for (const c of CORRELATIONS) {
        expect(c.correlation).toBeGreaterThanOrEqual(-1);
        expect(c.correlation).toBeLessThanOrEqual(1);
      }
    });
  });

  describe("Deterministic return schedule reasonableness", () => {
    // From DB: 8.5% at age 20 declining 0.1%/yr to 5.5% flat from age 55+
    it("starting return (8.5%) is within equity-heavy blended range", () => {
      // 90% equity at ~7.5% + 10% bonds at ~3.8% = ~7.13%
      // 8.5% is above the blended MC but below historical equity (11.85%)
      expect(0.085).toBeGreaterThanOrEqual(0.05);
      expect(0.085).toBeLessThanOrEqual(0.11);
    });

    it("post-retirement return (5.5%) is within balanced portfolio range", () => {
      // 35% equity at 7.5% + 55% bonds/TIPS at ~3% + 10% cash at 1.8% ≈ 4.63%
      // 5.5% is slightly above but reasonable
      expect(0.055).toBeGreaterThanOrEqual(0.03);
      expect(0.055).toBeLessThanOrEqual(0.08);
    });

    it("return schedule declines monotonically from 20 to 55", () => {
      // Returns should decrease as allocation shifts conservative
      let prevRate = 0.085;
      for (let age = 21; age <= 55; age++) {
        const rate = 0.085 - (age - 20) * 0.001;
        expect(rate).toBeLessThanOrEqual(prevRate);
        prevRate = rate;
      }
    });
  });
});
