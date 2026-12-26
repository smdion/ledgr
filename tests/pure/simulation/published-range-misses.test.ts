import { describe, expect, it } from "vitest";
import type { ForecastClass } from "@/lib/config/class-forecasts";
import { PUBLISHED_RANGES } from "@/lib/config/published-ranges";
import { publishedRangeMisses } from "@/lib/pure/simulation/published-range-misses";

type Figures = Record<
  ForecastClass,
  { compounded: number; volatility: number }
>;

/** Every class at the middle of its published ranges; International Bonds has no range. */
function midRangeFigures(): Figures {
  const figures: Figures = {
    "US Equities": { compounded: 0, volatility: 0 },
    "International Equities": { compounded: 0, volatility: 0 },
    "US Bonds": { compounded: 0, volatility: 0 },
    "International Bonds": { compounded: 9, volatility: 9 },
    TIPS: { compounded: 0, volatility: 0 },
    Cash: { compounded: 0, volatility: 0 },
  };
  for (const range of PUBLISHED_RANGES)
    figures[range.assetClass] = {
      compounded: (range.return.min + range.return.max) / 2,
      volatility: (range.volatility.min + range.volatility.max) / 2,
    };
  return figures;
}

describe("publishedRangeMisses", () => {
  it("finds no miss for figures inside every range, and skips a class with no range", () => {
    expect(publishedRangeMisses(midRangeFigures(), 0)).toEqual([]);
  });

  it("counts a figure on a limit as inside", () => {
    const figures = midRangeFigures();
    figures.Cash = { compounded: 0.04, volatility: 0.005 };
    expect(publishedRangeMisses(figures, 0)).toEqual([]);
  });

  it("names each figure above or below its range, in the table's order", () => {
    const figures = midRangeFigures();
    figures.TIPS = { compounded: 0.005, volatility: 0.07 };
    figures["US Equities"].volatility = 0.25;
    const misses = publishedRangeMisses(figures, 0);
    expect(
      misses.map(({ assetClass, figure, side }) => [assetClass, figure, side]),
    ).toEqual([
      ["US Equities", "volatility", "above"],
      ["TIPS", "return", "below"],
      ["TIPS", "volatility", "above"],
    ]);
    expect(misses.map((miss) => miss.value)).toEqual([
      0.25,
      expect.closeTo(0.005, 12),
      0.07,
    ]);
  });

  it("adds the inflation the ranges include to a return, not to a volatility", () => {
    const figures = midRangeFigures();
    const bondMisses = () =>
      publishedRangeMisses(figures, 0.02).filter(
        (miss) => miss.assetClass === "US Bonds",
      );
    // US Bonds' range is 2% to 6%: 3.9% above inflation compounds with 2% to about 5.98%.
    figures["US Bonds"] = { compounded: 0.039, volatility: 0.05 };
    expect(bondMisses()).toEqual([]);
    // 4.1% above inflation compounds with 2% to about 6.18%, past the 6% limit.
    figures["US Bonds"].compounded = 0.041;
    const [miss, ...others] = bondMisses();
    expect(others).toEqual([]);
    expect(miss).toMatchObject({
      assetClass: "US Bonds",
      figure: "return",
      side: "above",
    });
    expect(miss!.value).toBeCloseTo(1.041 * 1.02 - 1, 12);
  });
});
