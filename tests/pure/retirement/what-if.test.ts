/* eslint-disable no-restricted-syntax -- as unknown as builds a nest egg reading with only the points the what-if reads */
import { describe, it, expect } from "vitest";
import type { NestEggReading } from "@/lib/pure/retirement/nest-egg-reading";
import {
  fixedSide,
  payloadOptionsOf,
  spendingLeverReach,
  whatIfPlanOf,
  withExpenseDelta,
  withExtraSaving,
  whatIfRefusal,
  type PlanChange,
  type WhatIfPlan,
} from "@/lib/pure/retirement/what-if";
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

/** A change to the plan: 0 for whatever isn't asked for. */
const change = (asked: Partial<PlanChange>): PlanChange => ({
  retireYears: 0,
  retirementSpending: 0,
  extraSaving: 0,
  ...asked,
});

describe("payloadOptionsOf", () => {
  it("sets no option without a what-if, or for a change of 0", () => {
    expect(payloadOptionsOf(undefined)).toEqual({});
    expect(payloadOptionsOf(change({ extraSaving: 500 }))).toEqual({});
  });

  it("moves retirement by the years, and the Retirement budget by a year of the monthly change", () => {
    expect(payloadOptionsOf(change({ retireYears: 3 }))).toEqual({
      retirementAgeDelta: 3,
    });
    expect(payloadOptionsOf(change({ retirementSpending: -500 }))).toEqual({
      retirementExpenseDelta: -6000,
    });
    expect(
      payloadOptionsOf(change({ retireYears: 2, retirementSpending: 100 })),
    ).toEqual({ retirementAgeDelta: 2, retirementExpenseDelta: 1200 });
  });
});

describe("withExtraSaving", () => {
  const plan = {
    today: "2026-10-15",
    withdrawalsStartYear: 2029,
    inflation: 0.1,
  };

  it("saves the months left this year, then whole years until retirement, in today's dollars", () => {
    // November and December; then 12 months grown by one and two years of 10% prices.
    const amounts = withExtraSaving([], 100, plan).map((o) => [
      o.year,
      o.lumpSums?.map((l) => l.amount),
    ]);
    expect(amounts).toEqual([
      [2026, [200]],
      [2027, [1320]],
      [2028, [1452]],
    ]);
  });

  it("keeps the plan's own changes, and adds none for $0 or once retired", () => {
    const own = [{ year: 2027 }];
    expect(withExtraSaving(own, 0, plan)).toEqual(own);
    expect(
      withExtraSaving(own, 100, { ...plan, withdrawalsStartYear: 2026 }),
    ).toEqual(own);
    expect(withExtraSaving(own, 100, plan)).toHaveLength(4);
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
    expect(whatIfRefusal(change({ retireYears: -2 }), PLAN)).toBeNull();
    expect(whatIfRefusal(change({ retireYears: 10 }), PLAN)).toBeNull();
  });

  it("refuses a plan with no earner: no retirement to move, though its spending can", () => {
    const noEarner = { ...PLAN, earners: [] };
    expect(whatIfRefusal(change({ retireYears: 1 }), noEarner)).toBe(
      "noEarner",
    );
    expect(
      whatIfRefusal(change({ retirementSpending: 100 }), noEarner),
    ).toBeNull();
  });

  it("refuses an earner already retired, a move into the past, and one at the plan's end", () => {
    const retired = {
      ...PLAN,
      earners: [{ retirementYear: 2025, endYear: 2070 }],
    };
    expect(whatIfRefusal(change({ retireYears: 2 }), retired)).toBe(
      "alreadyRetired",
    );
    const soon = {
      ...PLAN,
      earners: [{ retirementYear: 2027, endYear: 2070 }],
    };
    expect(whatIfRefusal(change({ retireYears: -2 }), soon)).toBe(
      "retiresInThePast",
    );
    const late = {
      ...PLAN,
      earners: [{ retirementYear: 2065, endYear: 2070 }],
    };
    expect(whatIfRefusal(change({ retireYears: 5 }), late)).toBe(
      "retiresAtPlanEnd",
    );
  });

  it("refuses a spending cut below $0, and runs one to exactly $0", () => {
    expect(whatIfRefusal(change({ retirementSpending: -5001 }), PLAN)).toBe(
      "spendingBelowZero",
    );
    expect(
      whatIfRefusal(change({ retirementSpending: -5000 }), PLAN),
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

describe("fixedSide", () => {
  it("reads a side at fixed returns: whether it holds, when it fails, and both balances", () => {
    expect(
      fixedSide(
        planVerdictReadingFor(undefined, 0.93),
        nestEgg(900_000, 400_000),
      ),
    ).toMatchObject({
      holds: true,
      failure: null,
      atRetirement: { year: 2031, fixed: { today: 900_000 } },
    });
    expect(
      fixedSide(planVerdictReadingFor(80, undefined), nestEgg(750_000, 0)),
    ).toMatchObject({
      holds: false,
      failure: { year: 2046, reason: "depleted" },
      atEnd: { fixed: { today: 0 } },
    });
  });

  it("is null when the Fixed-return plan isn't set up", () => {
    const unset = planVerdictReadingFor(undefined, undefined);
    const baseline = { absent: "notConfigured" as const, why: null };
    expect(fixedSide({ ...unset, baseline }, nestEgg(1, 1))).toBeNull();
  });
});
