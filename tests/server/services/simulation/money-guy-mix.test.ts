/**
 * The Money Guy growth choice: the plan and a typical Simulation run grow at Money Guy's one rate
 * for today's age, and the swings come from the Balanced mix. Rates worked by hand from the
 * published rule: 10% at 20 or younger, 0.1 point lower for each year of age, 5.5% at 65 or older,
 * compounded monthly.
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

/** 8% and 5.5% a year, compounded monthly: (1 + .08 ÷ 12)^12 − 1 and (1 + .055 ÷ 12)^12 − 1. */
const AT_40 = 0.0829995;
const AT_65 = 0.0564079;

describe("the Money Guy choice's rate", () => {
  it("at 40 it is 8% every year, whenever the plan retires", () => {
    for (const retirementAge of [50, 65])
      for (const age of [40, 50, 65, 90])
        expect(rateAt(plan(40, retirementAge), age)).toBeCloseTo(AT_40, 6);
  });

  it("at 70 it is 5.5% every year, retired or not", () => {
    for (const retirementAge of [62, 72])
      for (const age of [70, 80, 95])
        expect(rateAt(plan(70, retirementAge), age)).toBeCloseTo(AT_65, 6);
  });

  it("the Simulation is centred on the plan's own line, whatever the inflation", () => {
    for (const inflation of [0.02, 0.04])
      expect(centreRatesFor(model())(plan(40, 65))).toEqual(
        planGrowth(model(), plan(40, 65), inflation).rates,
      );
  });

  it("a mix has no rates of its own to centre on", () => {
    expect(growsAtOwnRates("moneyGuy")).toBe(true);
    expect(growsAtOwnRates("typedRates")).toBe(true);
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
