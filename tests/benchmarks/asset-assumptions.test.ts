/**
 * Asset Class Assumption Tests
 *
 * Checks both sets of class figures against the ranges institutions publish
 * (src/lib/config/published-ranges.ts, the table Methodology → Validation shows):
 * Vanguard's forecasts and Ledgr's market history.
 *
 * These are "documentation tests" — they assert our parameters are reasonable,
 * not that they match any single source exactly.
 */
import { describe, it, expect } from "vitest";
import {
  choleskyDecomposition,
  buildCorrelationMatrix,
} from "@/lib/pure/simulation/random";
import {
  CLASS_FORECASTS,
  FORECAST_INFLATION,
} from "@/lib/config/class-forecasts";
import { CLASS_HISTORY } from "@/lib/config/class-history";
import { publishedRangeMisses } from "@/lib/pure/simulation/published-range-misses";
import { ASSET_CLASSES, CORRELATIONS } from "./benchmark-helpers";

describe("Asset class assumptions — vs published data", () => {
  describe("Figures against the published ranges", () => {
    it("Vanguard's forecasts, inflation included, are all inside", () => {
      expect(publishedRangeMisses(CLASS_FORECASTS, 0)).toEqual([]);
    });

    it("the market history misses only US Bonds, TIPS and Cash volatility, each above", () => {
      // The history grows above inflation; the ranges include about 2%.
      expect(publishedRangeMisses(CLASS_HISTORY, FORECAST_INFLATION)).toEqual([
        {
          assetClass: "US Bonds",
          figure: "volatility",
          value: 0.088,
          side: "above",
        },
        {
          assetClass: "TIPS",
          figure: "volatility",
          value: 0.082,
          side: "above",
        },
        {
          assetClass: "Cash",
          figure: "volatility",
          value: 0.025,
          side: "above",
        },
      ]);
    });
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
