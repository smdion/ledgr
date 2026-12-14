/** A run's deepest cut below the Retirement budget, and the median of those cuts in the tenth of
 *  runs that cut deepest. Hand-worked. */
import { describe, it, expect } from "vitest";
import {
  deepestCut,
  worstRunsDeepestCut,
} from "@/lib/pure/simulation/spending-cuts";

/** Spending years on a 1,000 budget, each spending `spent`; `unmet` marks a year whose need
 *  went materially unmet. */
const years = (spent: readonly number[], unmet: readonly number[] = []) =>
  spent.map((spending, i) => ({
    spending,
    budget: 1_000,
    row: { unmetNeedMaterial: unmet.includes(i) },
  }));

describe("deepestCut", () => {
  it("is 1 less the lowest ratio of spending to the budget", () => {
    // Spending at 100%, 90%, then 72% of the budget: the deepest cut is 28%.
    expect(deepestCut(years([1_000, 900, 720, 800]))).toBeCloseTo(0.28, 10);
  });

  it("is 0 when spending never falls below the budget, a raise above it included", () => {
    expect(deepestCut(years([1_000, 1_100, 1_050]))).toBe(0);
    expect(deepestCut([])).toBe(0);
  });

  it("reads a year whose need went unmet as the whole budget cut, whatever its target", () => {
    // The target still asks for the full budget, but the money ran out in year 3.
    expect(deepestCut(years([1_000, 1_000, 1_000], [2]))).toBe(1);
  });
});

describe("worstRunsDeepestCut", () => {
  it("is null with no run that spends", () => {
    expect(worstRunsDeepestCut([])).toBeNull();
  });

  it("takes the median of the tenth of runs that cut deepest", () => {
    // 20 runs: the 2 deepest are 0.4 and 0.3, so their median is 0.35.
    const cuts = [0.4, 0.3, ...Array.from({ length: 18 }, (_, i) => i / 100)];
    expect(worstRunsDeepestCut(cuts)).toBeCloseTo(0.35, 10);
  });

  it("rounds the tenth up, and an odd count reads its middle run", () => {
    // 21 runs: a tenth is 2.1, so the 3 deepest (0.5, 0.4, 0.3); their median is 0.4.
    const cuts = [0.3, 0.5, 0.4, ...Array.from({ length: 18 }, () => 0.1)];
    expect(worstRunsDeepestCut(cuts)).toBeCloseTo(0.4, 10);
  });

  it("a tenth of 30 runs is exactly 3", () => {
    // 3 deepest: 0.9, 0.6, 0.3 → 0.6. A fourth run (0.2) would move it to 0.45.
    const cuts = [0.9, 0.6, 0.3, 0.2, ...Array.from({ length: 26 }, () => 0)];
    expect(worstRunsDeepestCut(cuts)).toBeCloseTo(0.6, 10);
  });

  it("is 0 when no run cuts", () => {
    expect(worstRunsDeepestCut([0, 0, 0])).toBe(0);
  });
});
