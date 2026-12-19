/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal decumulation rows without every unrelated engine field */
/**
 * assessPlan — the one plan judge (fictional year rows).
 */
import { describe, it, expect } from "vitest";
import {
  assessPlan,
  dominantFailureReason,
} from "@/lib/pure/retirement/plan-outcome";
import type { ProjectionResult } from "@/lib/pure/engine/types";

type Row = {
  age: number;
  retirementBalance: number;
  unmetNeed?: number;
  unmetNeedMaterial?: boolean;
  penaltyAvoidedShortfall?: number;
  afterTaxNeed?: number;
  phase?: "accumulation" | "decumulation";
  amountFromBalance?: boolean;
  budgetOnlyExpenses?: number;
  ssIncome?: number;
  totalWithdrawal?: number;
};
const plan = (rows: Row[]) =>
  ({
    projectionByYear: rows.map((r) => ({
      phase: "decumulation",
      year: 2000 + r.age,
      afterTaxNeed: 60000,
      shortfallMaterialityFloor: Math.max(50, (r.afterTaxNeed ?? 60000) * 0.01),
      ...r,
    })),
  }) as unknown as Pick<ProjectionResult, "projectionByYear">;

describe("assessPlan", () => {
  it("succeeds when every retirement year is funded and money lasts", () => {
    expect(
      assessPlan(
        plan([
          { age: 64, retirementBalance: 0, phase: "accumulation" },
          { age: 65, retirementBalance: 500000 },
          { age: 66, retirementBalance: 450000 },
        ]),
      ),
    ).toEqual({
      succeeded: true,
      failureAge: null,
      failureYear: null,
      failureReason: null,
    });
  });

  it("fails the year retirement money runs out", () => {
    expect(
      assessPlan(
        plan([
          { age: 65, retirementBalance: 50000 },
          { age: 66, retirementBalance: 0 },
          {
            age: 67,
            retirementBalance: 0,
            unmetNeed: 60000,
            unmetNeedMaterial: true,
          },
        ]),
      ),
    ).toMatchObject({
      succeeded: false,
      failureAge: 66,
      failureReason: "depleted",
    });
  });

  it("out of money with Social Security covering every later year: the plan held", () => {
    expect(
      assessPlan(
        plan([
          { age: 70, retirementBalance: 20000 },
          { age: 71, retirementBalance: 0 },
          { age: 72, retirementBalance: 0, afterTaxNeed: 0 },
          { age: 73, retirementBalance: 0, afterTaxNeed: 0 },
        ]),
      ).succeeded,
    ).toBe(true);
  });

  it("a few dollars left is out of money (below the year's materiality floor)", () => {
    expect(
      assessPlan(
        plan([
          { age: 80, retirementBalance: 3 },
          {
            age: 81,
            retirementBalance: 0,
            unmetNeed: 60000,
            unmetNeedMaterial: true,
          },
        ]),
      ),
    ).toMatchObject({ failureAge: 80, failureReason: "depleted" });
  });

  it("spending down to $0 in the plan's final year, every year funded, succeeds", () => {
    expect(
      assessPlan(
        plan([
          { age: 94, retirementBalance: 40000 },
          { age: 95, retirementBalance: 0 },
        ]),
      ).succeeded,
    ).toBe(true);
  });

  it("unmet spending while money remains: a penalty gap when locked money is most of it", () => {
    expect(
      assessPlan(
        plan([
          {
            age: 56,
            retirementBalance: 900000,
            unmetNeed: 30000,
            unmetNeedMaterial: true,
            penaltyAvoidedShortfall: 30000,
          },
        ]),
      ),
    ).toMatchObject({ failureAge: 56, failureReason: "penaltyGap" });
    expect(
      assessPlan(
        plan([
          {
            age: 80,
            retirementBalance: 900000,
            unmetNeed: 30000,
            unmetNeedMaterial: true,
            penaltyAvoidedShortfall: 1000,
          },
        ]),
      ),
    ).toMatchObject({ failureAge: 80, failureReason: "shortfall" });
  });

  it("a non-material shortfall doesn't fail the plan", () => {
    expect(
      assessPlan(
        plan([
          {
            age: 70,
            retirementBalance: 300000,
            unmetNeed: 20,
            unmetNeedMaterial: false,
          },
          { age: 71, retirementBalance: 280000 },
        ]),
      ).succeeded,
    ).toBe(true);
  });
});

// A strategy that sizes its amount from the balance (`amountFromBalance`) derives its year's
// need from that amount, so with no money its `afterTaxNeed` is 0. The judge's later-year scan
// asks such a year for the Retirement budget less Social Security (`stillDue`). The engine marks
// the year itself unmet when its money is gone and nothing was drawn (`withYearFunding`).
describe("assessPlan: years the strategy sized from the balance", () => {
  const sized = (r: Row): Row => ({
    amountFromBalance: true,
    afterTaxNeed: 0,
    budgetOnlyExpenses: 40000,
    ssIncome: 0,
    totalWithdrawal: 0,
    ...r,
  });

  it("no money from the first year, with the budget due: runs out that year", () => {
    expect(
      assessPlan(
        plan([
          sized({ age: 65, retirementBalance: 0 }),
          sized({ age: 66, retirementBalance: 0 }),
        ]),
      ),
    ).toMatchObject({
      succeeded: false,
      failureAge: 65,
      failureReason: "depleted",
    });
  });

  it("a one-year plan that starts with no money fails that year, its row marked unmet", () => {
    expect(
      assessPlan(
        plan([
          sized({
            age: 65,
            retirementBalance: 0,
            unmetNeed: 40000,
            unmetNeedMaterial: true,
          }),
        ]),
      ),
    ).toMatchObject({ failureAge: 65, failureReason: "depleted" });
  });

  it("draws its whole balance, then the budget is due with nothing left: runs out the year it emptied", () => {
    expect(
      assessPlan(
        plan([
          sized({
            age: 65,
            retirementBalance: 0,
            afterTaxNeed: 5000,
            totalWithdrawal: 5000,
          }),
          sized({ age: 66, retirementBalance: 0 }),
        ]),
      ),
    ).toMatchObject({ failureAge: 65, failureReason: "depleted" });
  });

  it("a final-year spend-down below the budget held: the money lasted the plan", () => {
    expect(
      assessPlan(
        plan([
          sized({ age: 94, retirementBalance: 30000, afterTaxNeed: 30000 }),
          sized({
            age: 95,
            retirementBalance: 0,
            afterTaxNeed: 25000,
            totalWithdrawal: 25000,
          }),
        ]),
      ).succeeded,
    ).toBe(true);
  });

  it("out of money with Social Security at or over the budget every later year: the plan held", () => {
    expect(
      assessPlan(
        plan([
          sized({
            age: 70,
            retirementBalance: 0,
            afterTaxNeed: 8000,
            totalWithdrawal: 8000,
          }),
          sized({ age: 71, retirementBalance: 0, ssIncome: 40000 }),
          sized({ age: 72, retirementBalance: 0, ssIncome: 45000 }),
        ]),
      ).succeeded,
    ).toBe(true);
  });

  it("a small balance the strategy draws a little from every year: money remains, the plan held", () => {
    expect(
      assessPlan(
        plan([
          sized({
            age: 65,
            retirementBalance: 4800,
            afterTaxNeed: 200,
            totalWithdrawal: 200,
          }),
          sized({
            age: 66,
            retirementBalance: 4900,
            afterTaxNeed: 190,
            totalWithdrawal: 190,
          }),
        ]),
      ).succeeded,
    ).toBe(true);
  });
});

describe("failure wording", () => {
  it("names the most common way failing futures fail", () => {
    expect(
      dominantFailureReason({ depleted: 0.05, penaltyGap: 0.2, shortfall: 0 }),
    ).toBe("penaltyGap");
    expect(
      dominantFailureReason({ depleted: 0, penaltyGap: 0, shortfall: 0 }),
    ).toBeNull();
  });
});
