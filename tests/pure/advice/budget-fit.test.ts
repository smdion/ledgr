/** The note on savings advice: whether the amount a month fits what the budget leaves. */
import { describe, expect, it } from "vitest";
import { budgetFitOf } from "@/lib/pure/advice/budget-fit";
import { budgetFitNote } from "@/lib/config/display-labels/savings";
import {
  computeMaxMonthlyFunding,
  type CapacityPerson,
} from "@/lib/pure/savings/savings-capacity";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import { recommendationsFromMilestones } from "@/lib/pure/advice/recommendations";
import { makeInput, makeSavings } from "../../fixtures/milestones";

const earner = (netPay: number, budgetPerMonth = 2): CapacityPerson => ({
  paycheck: { netPay, periodsPerYear: 26 },
  job: { id: 1 },
  budgetPerMonth,
});
const noteOf = (perMonth: number, left: number | null) => {
  const fit = budgetFitOf(perMonth, left);
  return fit ? budgetFitNote(fit) : null;
};

describe("whether a monthly amount fits the budget", () => {
  // One earner: $3,000 × 2 checks a month = $6,000, less a $4,500 budget, leaves $1,500.
  const left = computeMaxMonthlyFunding([earner(3_000)], 4_500);

  it("fits under what is left", () => {
    expect(noteOf(500, left)).toBe(
      "Fits your monthly budget, which leaves $1,500.00 before savings goals. A contribution you pay from the bank with no budget line isn't counted.",
    );
  });

  it("doesn't fit over what is left, and says by how much", () => {
    expect(noteOf(1_900, left)).toBe(
      "Doesn't fit your monthly budget, which leaves $1,500.00 before savings goals: $400.00 short.",
    );
  });

  it("just fits at exactly what is left, to the cent", () => {
    expect(noteOf(1_500, left)).toMatch(/^Fits/);
    expect(noteOf(1_500.004, left)).toMatch(/^Fits/);
    expect(noteOf(1_500.01, left)).toMatch(/: \$0\.01 short\.$/);
  });

  it("counts both people's take-home", () => {
    // $6,000 + $2,000 × 2 = $10,000, less $4,500, leaves $5,500.
    const both = computeMaxMonthlyFunding(
      [earner(3_000), earner(2_000)],
      4_500,
    );
    expect(noteOf(1_900, both)).toBe(
      "Fits your monthly budget, which leaves $5,500.00 before savings goals. A contribution you pay from the bank with no budget line isn't counted.",
    );
  });

  it("says when the budget is already over the take-home pay", () => {
    expect(noteOf(500, computeMaxMonthlyFunding([earner(3_000)], 6_300))).toBe(
      "Doesn't fit your monthly budget, which is already $300.00 over your take-home pay.",
    );
  });

  it("a budget that takes all the pay leaves $0.00, float dust or not", () => {
    for (const none of [0, -0.001, 0.001])
      expect(noteOf(500, none)).toBe(
        "Doesn't fit your monthly budget, which leaves $0.00 before savings goals: $500.00 short.",
      );
  });

  it("says nothing with no paycheck or no budget", () => {
    const noPay = computeMaxMonthlyFunding(
      [{ paycheck: null, job: null }],
      4_500,
    );
    expect(noteOf(500, noPay)).toBeNull();
    expect(noteOf(500, null)).toBeNull();
  });
});

describe("which advice carries it", () => {
  // Saving 10% of $120,000: 25% needs $1,500.00 more a month, 15% needs $500.00.
  const savings = makeSavings({
    rate: 0.1,
    retirementRate: 0.1,
    saved: 12_000,
    compensation: 120_000,
  });
  const judged = (
    budgetLeft: number | null,
    savingsTargetSource: "moneyGuy" | "personalFinance" = "moneyGuy",
  ) =>
    evaluateMilestones(makeInput({ savings, savingsTargetSource, budgetLeft }));

  it.each([
    ["moneyGuy", "savingsRate", 1_400, 100],
    ["personalFinance", "pfRetirementRate", 400, 100],
  ] as const)(
    "%s: the %s advice, short to the cent",
    (source, id, left, shortBy) => {
      const of = (budgetLeft: number | null) => {
        const results = judged(budgetLeft, source);
        return {
          milestone: results.find((r) => r.id === id)!,
          advice: recommendationsFromMilestones(results).find(
            (r) => r.id === id,
          )!,
        };
      };
      const withNote = of(left);
      expect(withNote.milestone.budgetFit).toEqual({ left, shortBy });
      expect(withNote.advice.budgetFit).toEqual({ left, shortBy });
      // A note only: the advice, its amount and what ranks it stay.
      const without = of(null);
      expect(without.advice.budgetFit).toBeUndefined();
      expect({ ...withNote.advice, budgetFit: undefined }).toEqual({
        ...without.advice,
        budgetFit: undefined,
      });
    },
  );

  it("no advice without an amount a month: the match, the IRS limits and the rest", () => {
    const carrying = judged(1_400)
      .filter((r) => r.budgetFit)
      .map((r) => r.id);
    // Step 7 is the same 25% advice, under the Financial Order of Operations.
    expect(carrying.sort()).toEqual(["foo7", "savingsRate"]);
  });

  it("none once the rate is reached", () => {
    const reached = evaluateMilestones(
      makeInput({
        savings: makeSavings({ rate: 0.3, saved: 45_000 }),
        budgetLeft: 1_400,
      }),
    );
    expect(reached.some((r) => r.budgetFit)).toBe(false);
  });
});
