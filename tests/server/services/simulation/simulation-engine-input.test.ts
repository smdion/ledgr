/**
 * The Simulation's engine input (simulation-engine-input.ts). Uncentred, its fixed-return line
 * runs at the mix's median rate. Centred, it keeps the household's return table: the table is
 * what the trials centre on, so swapping in the mix's rates would make every scale 1.
 */
import { describe, it, expect, vi } from "vitest";
import type { Db } from "@/lib/db";
import { simulationEngineInput } from "@/server/services/simulation/simulation-engine-input";
import { centredReturnScales } from "@/lib/pure/simulation/return-centre";
import { buildCorrelationMatrix } from "@/lib/pure/simulation/random";

vi.mock("@/server/services/simulation/simulation-stock-share", () => ({
  simulationStockShareByAge: async () => undefined,
}));

const classes = [
  { id: 1, name: "Stocks", meanReturn: 0.1, stdDev: 0.18 },
  { id: 2, name: "Bonds", meanReturn: 0.04, stdDev: 0.06 },
];
const correlations = [{ classAId: 1, classBId: 2, correlation: 0.2 }];
const glidePath = [
  { age: 35, allocations: { 1: 0.8, 2: 0.2 } },
  { age: 65, allocations: { 1: 0.4, 2: 0.6 } },
];
const plan = {
  asOfDate: new Date(2026, 5, 1),
  currentAge: 35,
  retirementYear: 2046,
  projectionEndYear: 2056,
};
const table = [
  { label: "Age 35", rate: 0.06 },
  { label: "Age 55", rate: 0.05 },
];
const household = { ...plan, returnRates: table };
const db = {} as Db;

describe("simulationEngineInput", () => {
  it("runs the fixed-return line on the mix's rates when not centred", async () => {
    const input = await simulationEngineInput(
      db,
      household,
      glidePath,
      classes,
      correlations,
      false,
    );
    expect(input.returnRates).toHaveLength(31);
    expect(input.returnRates[0]).toMatchObject({ label: "Age 35" });
    expect(input.returnRates[0]!.rate).not.toBe(0.06);
  });

  it("keeps the household's return table when centred, so the scales are not all 1", async () => {
    const input = await simulationEngineInput(
      db,
      household,
      glidePath,
      classes,
      correlations,
      true,
    );
    expect(input.returnRates).toEqual(table);
    const scales = centredReturnScales({
      ages: [35, 45, 55],
      assetClasses: classes,
      correlationMatrix: buildCorrelationMatrix(classes, correlations),
      glidePath,
      returnRates: input.returnRates,
    });
    expect(scales.some((k) => Math.abs(k - 1) > 0.001)).toBe(true);
  });
});
