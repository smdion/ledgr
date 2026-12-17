/** The return the Simulation card shows: the mix's own stats, or moved to the table when the run
 *  is centred. */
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
const args = { age: 35, assetClasses, correlations, glidePath };

describe("shownReturnStats", () => {
  it("shows the mix's own stats when not centred", () => {
    const own = shownReturnStats({
      ...args,
      returnRates: table,
      centred: false,
    });
    expect(own).toEqual(
      blendedReturnStats(
        assetClasses,
        buildCorrelationMatrix(assetClasses, correlations),
        glidePath,
        35,
      ),
    );
    expect(geometricMean(own.expectedReturn, own.volatility)).not.toBeCloseTo(
      0.06,
      3,
    );
  });

  it("moves the mix to the table's level when centred", () => {
    const shown = shownReturnStats({
      ...args,
      returnRates: table,
      centred: true,
    });
    expect(geometricMean(shown.expectedReturn, shown.volatility)).toBeCloseTo(
      0.06,
      6,
    );
  });
});
