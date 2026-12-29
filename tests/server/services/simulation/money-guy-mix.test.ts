/**
 * The Money Guy growth choice: the plan and a typical Simulation run grow at Money Guy's yearly
 * rates, and the swings come from the Balanced mix. Rates worked by hand from the published rule:
 * 10% at 20, sliding evenly to 5.5% at the plan's retirement age, and 5.5% after.
 */
import "../../../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import type { GrowthModel } from "@/server/services/simulation/growth-model";
import {
  growsAtOwnRates,
  planGrowth,
} from "@/server/services/simulation/growth-model";
import { centreRatesFor } from "@/server/services/simulation/simulation-centre";
import {
  returnRateAtAge,
  returnRatesByAge,
} from "@/lib/pure/simulation/return-rate-breakpoints";

/** Only the fields the rates read. */
const model = (over: Partial<GrowthModel> = {}) =>
  ({
    growthChoice: "moneyGuy",
    notConfigured: null,
    ...over,
  }) as GrowthModel;

const plan = (currentAge: number, retirementAge: number) => ({
  asOfDate: new Date(2026, 0, 1),
  currentAge,
  retirementYear: 2026 + retirementAge - currentAge,
  projectionEndYear: 2026 + 95 - currentAge,
});

const rateAt = (p: ReturnType<typeof plan>, age: number) =>
  returnRateAtAge(returnRatesByAge(centreRatesFor(model())(p)!), age);

describe("the Money Guy choice's rates", () => {
  it("retiring at 65: 8% at 40, 5.5% from 65", () => {
    // 10% less 0.1 of a point for each of the 20 years since 20.
    expect(rateAt(plan(40, 65), 40)).toBeCloseTo(0.08, 6);
    expect(rateAt(plan(40, 65), 65)).toBeCloseTo(0.055, 6);
    expect(rateAt(plan(40, 65), 90)).toBeCloseTo(0.055, 6);
  });

  it("retiring at 50: the slide ends at 50", () => {
    // 4.5 points over 30 years is 0.15 of a point a year: 7% at 40.
    expect(rateAt(plan(40, 50), 40)).toBeCloseTo(0.07, 6);
    expect(rateAt(plan(40, 50), 50)).toBeCloseTo(0.055, 6);
  });

  it("already retired: 5.5% at every age", () => {
    for (const age of [70, 80, 95])
      expect(rateAt(plan(70, 62), age)).toBeCloseTo(0.055, 6);
  });

  it("the Simulation is centred on the plan's own line, whatever the inflation", () => {
    for (const inflation of [0.02, 0.04])
      expect(centreRatesFor(model())(plan(40, 65))).toEqual(
        planGrowth(model(), plan(40, 65), inflation).rates,
      );
  });

  it("a mix has no rates of its own to centre on", () => {
    expect(growsAtOwnRates("default")).toBe(false);
    expect(growsAtOwnRates(null)).toBe(false);
    expect(
      centreRatesFor(model({ growthChoice: "default" }))(plan(40, 65)),
    ).toBeUndefined();
  });

  it("the plan still runs when the Balanced mix it swings by can't be used", () => {
    const broken = model({ notConfigured: "no_glide_path" });
    expect(planGrowth(broken, plan(40, 65), 0.03)).toEqual(
      planGrowth(model(), plan(40, 65), 0.03),
    );
    expect(
      planGrowth({ ...broken, growthChoice: "default" }, plan(40, 65), 0.03),
    ).toEqual({ rates: [], notConfigured: "no_glide_path" });
  });
});
