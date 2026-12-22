/**
 * The Money Guy pick: a typical Simulation run grows at Money Guy's yearly rates, and the swings
 * come from the Balanced mix. Rates worked by hand from the published rule: 10% at 20, sliding
 * evenly to 5.5% at the plan's retirement age, and 5.5% after.
 */
import "../../../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import type { GrowthModel } from "@/server/services/simulation/growth-model";
import {
  planGrowthRates,
  simulationGrowth,
} from "@/server/services/simulation/growth-model";
import { centreRatesFor } from "@/server/services/simulation/simulation-centre";
import { shippedGrowthRates } from "@/server/data/shipped-growth-rates";
import {
  returnRateAtAge,
  returnRatesByAge,
} from "@/lib/pure/simulation/return-rate-breakpoints";

const TYPED = [
  { age: 30, rate: 0.08 },
  { age: 60, rate: 0.04 },
];

/** Only the fields the rates read. */
const model = (over: Partial<GrowthModel>) =>
  ({
    glidePath: "moneyGuy",
    centreOnRateTable: false,
    returnTable: [],
    rule: shippedGrowthRates(),
    ...over,
  }) as GrowthModel;

const plan = (currentAge: number, retirementAge: number) => ({
  asOfDate: new Date(2026, 0, 1),
  currentAge,
  retirementYear: 2026 + retirementAge - currentAge,
  projectionEndYear: 2026 + 95 - currentAge,
});

const rateAt = (m: GrowthModel, p: ReturnType<typeof plan>, age: number) =>
  returnRateAtAge(returnRatesByAge(centreRatesFor(m)(p)!), age);

describe("the Money Guy pick's rates", () => {
  it("retiring at 65: 8% at 40, 5.5% from 65", () => {
    // 10% less 0.1 of a point for each of the 20 years since 20.
    expect(rateAt(model({}), plan(40, 65), 40)).toBeCloseTo(0.08, 6);
    expect(rateAt(model({}), plan(40, 65), 65)).toBeCloseTo(0.055, 6);
    expect(rateAt(model({}), plan(40, 65), 90)).toBeCloseTo(0.055, 6);
  });

  it("retiring at 50: the slide ends at 50", () => {
    // 4.5 points over 30 years is 0.15 of a point a year: 7% at 40.
    expect(rateAt(model({}), plan(40, 50), 40)).toBeCloseTo(0.07, 6);
    expect(rateAt(model({}), plan(40, 50), 50)).toBeCloseTo(0.055, 6);
  });

  it("already retired: 5.5% at every age", () => {
    for (const age of [70, 80, 95])
      expect(rateAt(model({}), plan(70, 62), age)).toBeCloseTo(0.055, 6);
  });

  it("reads Money Guy's rule, never a typed table, with the household switch on or off", () => {
    for (const centreOnRateTable of [false, true]) {
      const m = model({ returnTable: TYPED, centreOnRateTable });
      expect(simulationGrowth(m)).toBe("rule");
      expect(rateAt(m, plan(40, 65), 40)).toBeCloseTo(0.08, 6);
      // The Fixed-return plan stays on the typed table.
      expect(planGrowthRates(m, plan(40, 65))[0]!.rate).toBe(0.08);
      expect(planGrowthRates(m, plan(40, 65)).at(-1)!.rate).toBe(0.04);
    }
  });

  it("with no typed table, it is the Fixed-return plan's own line", () => {
    expect(centreRatesFor(model({}))(plan(40, 65))).toEqual(
      planGrowthRates(model({}), plan(40, 65)),
    );
  });

  it("the other picks follow the household switch alone", () => {
    const balanced = { glidePath: "default" } as const;
    expect(simulationGrowth(model(balanced))).toBe("mix");
    expect(centreRatesFor(model(balanced))(plan(40, 65))).toBeUndefined();
    const on = { ...balanced, centreOnRateTable: true };
    expect(simulationGrowth(model(on))).toBe("rule");
    expect(simulationGrowth(model({ ...on, returnTable: TYPED }))).toBe(
      "table",
    );
  });
});
