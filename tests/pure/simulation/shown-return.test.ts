/** The return the Simulation card shows: the mix's own stats with the plan's inflation, or moved
 *  to the table when the run is centred. */
import { describe, it, expect } from "vitest";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import {
  blendedReturnStats,
  buildCorrelationMatrix,
  geometricMean,
} from "@/lib/pure/simulation/random";

const assetClasses = [
  { id: 1, name: "Stocks", meanReturn: 0.1, stdDev: 0.18 },
  { id: 2, name: "Bonds", meanReturn: 0.04, stdDev: 0.06 },
];
const correlations = [{ classAId: 1, classBId: 2, correlation: 0.2 }];
const glidePath = [
  { age: 35, allocations: { 1: 0.8, 2: 0.2 } },
  { age: 65, allocations: { 1: 0.4, 2: 0.6 } },
];
const table = [{ label: "Age 35", rate: 0.06 }];
const args = {
  age: 35,
  assetClasses,
  correlations,
  glidePath,
  inflationRate: 0.03,
};

describe("shownReturnStats", () => {
  it("shows the mix's own stats with the plan's inflation on top when not centred", () => {
    const own = shownReturnStats(args);
    const mix = blendedReturnStats(
      assetClasses,
      buildCorrelationMatrix(assetClasses, correlations),
      glidePath,
      35,
    )!;
    expect(1 + own.expectedReturn).toBeCloseTo(
      (1 + mix.expectedReturn) * 1.03,
      12,
    );
    expect(own.volatility).toBeCloseTo(mix.volatility * 1.03, 12);
    expect(geometricMean(own.expectedReturn, own.volatility)).not.toBeCloseTo(
      0.06,
      3,
    );
  });

  it("moves the mix to the table's level when centred", () => {
    const shown = shownReturnStats({ ...args, centreRates: table });
    expect(geometricMean(shown.expectedReturn, shown.volatility)).toBeCloseTo(
      0.06,
      6,
    );
  });
});
