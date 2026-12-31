/**
 * The Money Guy growth choice: the plan and a typical Simulation run grow at Money Guy's rate for
 * today's age until the primary person is 65, then at its rate for 65, and the swings come from the
 * Balanced mix. Rates worked by hand from the published rule: 10% at 20 or younger, 0.1 point lower
 * for each year of age, 5.5% at 65 or older, compounded monthly.
 */
import "../../../routers/setup-mocks";
import { describe, expect, it } from "vitest";
import {
  householdTimeline,
  planAgeInYear,
} from "@/lib/pure/household/household-timeline";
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
  withdrawalsStartYear: 2026 + retirementAge - currentAge,
  projectionEndYear: 2026 + 95 - currentAge,
});

const rateAt = (p: ReturnType<typeof plan>, age: number) =>
  returnRateAtAge(returnRatesByAge(centreRatesFor(model())(p)!), age);

/** 8% and 5.5% a year, compounded monthly: (1 + .08 ÷ 12)^12 − 1 and (1 + .055 ÷ 12)^12 − 1. */
const AT_40 = 0.0829995;
const AT_65 = 0.0564079;

/** What $100,000 left alone from `from` is worth at `to`, a year at each age between. */
const worthOf100k = (p: ReturnType<typeof plan>, from: number, to: number) => {
  let worth = 100_000;
  for (let age = from; age < to; age++) worth *= 1 + rateAt(p, age)!;
  return worth;
};

describe("the Money Guy choice's rate", () => {
  it("at 40 it is 8% until 65 and 5.5% from 65, whenever the plan retires", () => {
    for (const retirementAge of [50, 65, 70]) {
      for (const age of [40, 50, 64])
        expect(rateAt(plan(40, retirementAge), age)).toBeCloseTo(AT_40, 6);
      for (const age of [65, 66, 70, 90])
        expect(rateAt(plan(40, retirementAge), age)).toBeCloseTo(AT_65, 6);
    }
  });

  it("sim/MG65-1 [SIM-34] $100,000 at 40 is $734,018 at 65 and $965,750 at 70", () => {
    // 100,000 × (1 + .08 ÷ 12)^300, then × (1 + .055 ÷ 12)^60.
    expect(worthOf100k(plan(40, 65), 40, 65)).toBeCloseTo(734_017.6, 1);
    expect(worthOf100k(plan(40, 65), 40, 70)).toBeCloseTo(965_749.72, 1);
  });

  it("sim/MG65-2 [SIM-34] $100,000 at 65 is $464,821 at 93, whatever age the plan started at", () => {
    // 100,000 × (1 + .055 ÷ 12)^336. At a 39-year-old's 8.1% it would be $958,673.
    for (const startedAt of [39, 64, 65])
      expect(worthOf100k(plan(startedAt, 65), 65, 93)).toBeCloseTo(
        464_820.71,
        1,
      );
  });

  it("at 64 the starting rate, 5.6%, holds for that year alone", () => {
    // (1 + .056 ÷ 12)^12 − 1.
    expect(rateAt(plan(64, 67), 64)).toBeCloseTo(0.0574599, 6);
    expect(rateAt(plan(64, 67), 65)).toBeCloseTo(AT_65, 6);
  });

  it("a couple's rate drops the year the primary person turns 65, not the spouse", () => {
    const people = [
      { personId: 1, birthYear: 1966, retirementAge: 65, endAge: 95 },
      { personId: 2, birthYear: 1956, retirementAge: 72, endAge: 95 },
    ];
    const lineFor = (primaryPersonId: number) => {
      const timeline = householdTimeline({
        people,
        primaryPersonId,
        jobs: people.map((p) => ({ personId: p.personId, endDate: null })),
        baseYear: 2026,
      });
      const p = { asOfDate: new Date(2026, 0, 1), ...timeline };
      return (year: number) => rateAt(p, planAgeInYear(p, year));
    };
    // Primary born 1966, 60 in 2026: 6%, (1 + .06 ÷ 12)^12 − 1, to 2030, then 65 in 2031.
    const younger = lineFor(1);
    expect(younger(2026)).toBeCloseTo(0.0616778, 6);
    expect(younger(2030)).toBeCloseTo(0.0616778, 6);
    expect(younger(2031)).toBeCloseTo(AT_65, 6);
    // Primary born 1956, already 70: 5.5% from the start.
    const older = lineFor(2);
    expect(older(2026)).toBeCloseTo(AT_65, 6);
    expect(older(2040)).toBeCloseTo(AT_65, 6);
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
