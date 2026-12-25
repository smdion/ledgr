/* eslint-disable no-restricted-syntax -- as unknown as builds a nest egg reading with only the points the what-if reads */
import { describe, it, expect } from "vitest";
import { WHAT_IF_LEVERS } from "@/lib/config/what-if-levers";
import type { NestEggReading } from "@/lib/pure/retirement/nest-egg-reading";
import {
  payloadOptionsOf,
  spendingLeverReach,
  whatIfPlanOf,
  withExpenseDelta,
  whatIfReadingOf,
  whatIfRefusal,
  type WhatIfPlan,
} from "@/lib/pure/retirement/what-if";
import { zWhatIf } from "@/lib/pure/retirement/what-if.schema";
import { planVerdictReadingFor } from "../../fixtures/plan-verdict-reading";

/** Two earners retiring in 2040 and 2043, plans ending 2070 and 2072, a $60,000 budget. */
const PLAN: WhatIfPlan = {
  firstYear: 2026,
  earners: [
    { retirementYear: 2040, endYear: 2070 },
    { retirementYear: 2043, endYear: 2072 },
  ],
  retirementBudget: 60_000,
};

describe("zWhatIf", () => {
  it("takes one lever within its bounds", () => {
    expect(zWhatIf.parse({ lever: "retireYears", years: -2 })).toEqual({
      lever: "retireYears",
      years: -2,
    });
    expect(
      zWhatIf.parse({ lever: "retirementSpending", monthly: 1000 }),
    ).toEqual({ lever: "retirementSpending", monthly: 1000 });
  });

  it.each([
    { lever: "retireYears", years: 0 },
    { lever: "retireYears", years: 1.5 },
    { lever: "retireYears", years: WHAT_IF_LEVERS.retireYears.max + 1 },
    { lever: "retirementSpending", monthly: 0 },
    {
      lever: "retirementSpending",
      monthly: WHAT_IF_LEVERS.retirementSpending.min - 1,
    },
    { lever: "retireYears", years: 2, monthly: 100 },
    { lever: "returnRate", rate: 0.05 },
  ])("refuses %o", (input) => {
    expect(zWhatIf.safeParse(input).success).toBe(false);
  });
});

describe("payloadOptionsOf", () => {
  it("sets no option without a what-if", () => {
    expect(payloadOptionsOf(undefined)).toEqual({});
  });

  it("moves retirement by the years, and the Retirement budget by a year of the monthly change", () => {
    expect(payloadOptionsOf({ lever: "retireYears", years: 3 })).toEqual({
      retirementAgeDelta: 3,
    });
    expect(
      payloadOptionsOf({ lever: "retirementSpending", monthly: -500 }),
    ).toEqual({ retirementExpenseDelta: -6000 });
  });
});

describe("withExpenseDelta and spendingLeverReach", () => {
  it("leaves the budget as it is without a change, and adds one", () => {
    expect(withExpenseDelta(60_000, undefined)).toBe(60_000);
    expect(withExpenseDelta(60_000, -6000)).toBe(54_000);
  });

  const retired = (
    amountFromBalance: boolean,
    spendingSource: "budget" | "typed" | "carried",
  ) => ({ phase: "decumulation" as const, amountFromBalance, spendingSource });

  it("reaches every retirement year on the budget, and reads no working year", () => {
    expect(
      spendingLeverReach([{ phase: "accumulation" }, retired(false, "budget")]),
    ).toEqual({ sizedFromBalance: false, typedSpending: false });
  });

  it("finds a year sized from the balance, and a typed or carried year", () => {
    expect(spendingLeverReach([retired(true, "budget")])).toEqual({
      sizedFromBalance: true,
      typedSpending: false,
    });
    expect(
      spendingLeverReach([retired(false, "budget"), retired(false, "carried")]),
    ).toEqual({ sizedFromBalance: false, typedSpending: true });
  });
});

describe("whatIfPlanOf", () => {
  it("reads only people with a job in the plan, as the timeline does", () => {
    const people = [
      { personId: 1, birthYear: 1975, retirementAge: 65, endAge: 95 },
      { personId: 2, birthYear: 1958, retirementAge: 62, endAge: 92 },
    ];
    expect(
      whatIfPlanOf({
        firstYear: 2026,
        earnerIds: [1],
        people,
        retirementBudget: 60_000,
      }),
    ).toEqual({
      firstYear: 2026,
      earners: [{ retirementYear: 2040, endYear: 2070 }],
      retirementBudget: 60_000,
    });
  });
});

describe("whatIfRefusal", () => {
  it("runs a move every earner can make", () => {
    expect(whatIfRefusal({ lever: "retireYears", years: -2 }, PLAN)).toBeNull();
    expect(whatIfRefusal({ lever: "retireYears", years: 10 }, PLAN)).toBeNull();
  });

  it("refuses a plan with no earner: no retirement to move", () => {
    expect(
      whatIfRefusal(
        { lever: "retireYears", years: 1 },
        { ...PLAN, earners: [] },
      ),
    ).toBe("noEarner");
  });

  it("refuses an earner already retired, a move into the past, and one at the plan's end", () => {
    const retired = {
      ...PLAN,
      earners: [{ retirementYear: 2025, endYear: 2070 }],
    };
    expect(whatIfRefusal({ lever: "retireYears", years: 2 }, retired)).toBe(
      "alreadyRetired",
    );
    const soon = {
      ...PLAN,
      earners: [{ retirementYear: 2027, endYear: 2070 }],
    };
    expect(whatIfRefusal({ lever: "retireYears", years: -2 }, soon)).toBe(
      "retiresInThePast",
    );
    const late = {
      ...PLAN,
      earners: [{ retirementYear: 2065, endYear: 2070 }],
    };
    expect(whatIfRefusal({ lever: "retireYears", years: 5 }, late)).toBe(
      "retiresAtPlanEnd",
    );
  });

  it("refuses a spending cut below $0, and runs one to exactly $0", () => {
    expect(
      whatIfRefusal({ lever: "retirementSpending", monthly: -5001 }, PLAN),
    ).toBe("spendingBelowZero");
    expect(
      whatIfRefusal({ lever: "retirementSpending", monthly: -5000 }, PLAN),
    ).toBeNull();
  });
});

/** A nest egg reading with a fixed-return figure at retirement and at the end. */
const nestEgg = (atRetirement: number, atEnd: number) =>
  ({
    atRetirement: {
      age: 65,
      year: 2031,
      when: { year: 2031, ages: [], label: "2031" },
      baseline: { today: atRetirement, nominal: atRetirement * 1.2 },
      simulated: null,
    },
    atEnd: {
      age: 89,
      year: 2055,
      when: { year: 2055, ages: [], label: "2055" },
      baseline: { today: atEnd, nominal: atEnd * 2 },
      simulated: null,
    },
    notes: ["what-if note"],
  }) as unknown as NestEggReading;

describe("whatIfReadingOf", () => {
  it("sets both sides at fixed returns, with only the saved plan's Simulation", () => {
    const reading = whatIfReadingOf({
      whatIf: { lever: "retireYears", years: -2 },
      saved: {
        verdict: planVerdictReadingFor(undefined, 0.93),
        nestEgg: nestEgg(900_000, 400_000),
      },
      scenario: {
        verdict: planVerdictReadingFor(80, undefined),
        nestEgg: nestEgg(750_000, 0),
      },
      spendingReach: { sizedFromBalance: false, typedSpending: false },
    });
    expect(reading.saved).toMatchObject({
      holds: true,
      failure: null,
      atRetirement: { year: 2031, fixed: { today: 900_000 } },
    });
    expect(reading.scenario).toMatchObject({
      holds: false,
      failure: { year: 2046, reason: "depleted" },
      atEnd: { fixed: { today: 0 } },
    });
    expect(reading.savedSimulation).toMatchObject({ successRate: 0.93 });
    expect(reading.notes).toEqual(["what-if note"]);
  });

  it("reads a side as not set up when its Fixed-return plan isn't", () => {
    const unset = planVerdictReadingFor(undefined, undefined);
    const reading = whatIfReadingOf({
      whatIf: { lever: "retirementSpending", monthly: 100 },
      saved: { verdict: unset, nestEgg: nestEgg(1, 1) },
      scenario: {
        verdict: {
          ...unset,
          baseline: { absent: "notConfigured", why: null },
        },
        nestEgg: nestEgg(1, 1),
      },
      spendingReach: { sizedFromBalance: true, typedSpending: false },
    });
    expect(reading.scenario).toBeNull();
    expect(reading.spendingReach.sizedFromBalance).toBe(true);
  });
});
