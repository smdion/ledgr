import { describe, it, expect } from "vitest";
import { calculateRelocation } from "@/lib/pure/retirement/relocation";
import type {
  RelocationInput,
  RelocationScenarioInput,
} from "@/lib/pure/retirement/relocation.types";
import { AS_OF_DATE } from "../fixtures";
import { present } from "../../fixtures/answer-key";

type Overrides = Partial<Omit<RelocationInput, "current" | "relocation">> & {
  current?: Partial<RelocationScenarioInput>;
  relocation?: Partial<RelocationScenarioInput>;
};

function makeInput({
  current,
  relocation,
  ...overrides
}: Overrides = {}): RelocationInput {
  return {
    current: {
      monthlyExpenses: 5000,
      combinedSalary: 200000,
      ...current,
    },
    relocation: {
      monthlyExpenses: 7000,
      combinedSalary: 220000,
      ...relocation,
    },
    largePurchases: [],
    retirementAge: 60,
    withdrawalRate: 0.04,
    fiSpending: { mode: "todays_budget" },
    ...overrides,
  };
}

/** Today's Budget mode always has a target. */
const target = present;

describe("calculateRelocation", () => {
  describe("expense comparison", () => {
    it("computes annual expenses from monthly", () => {
      const result = calculateRelocation(makeInput());
      expect(result.current.annualExpenses).toBe(60000);
      expect(result.relocation.annualExpenses).toBe(84000);
    });

    it("computes expense deltas", () => {
      const result = calculateRelocation(makeInput());
      expect(result.annualExpenseDelta).toBe(24000);
      expect(result.monthlyExpenseDelta).toBe(2000);
    });

    it("computes percent increase", () => {
      const result = calculateRelocation(makeInput());
      // 24000 / 60000 = 0.4 (decimal fraction, not percentage points)
      expect(result.percentExpenseIncrease).toBe(0.4);
    });

    it("returns 0 percent increase when current expenses are 0", () => {
      const result = calculateRelocation(
        makeInput({ current: { monthlyExpenses: 0 } }),
      );
      expect(result.percentExpenseIncrease).toBe(0);
    });
  });

  describe("left-over rates", () => {
    it("computes current left-over rate", () => {
      const result = calculateRelocation(makeInput());
      // (200000 - 60000) / 200000 = 0.70
      expect(result.current.leftOverRate).toBeCloseTo(0.7, 2);
    });

    it("computes relocation left-over rate", () => {
      const result = calculateRelocation(makeInput());
      // (220000 - 84000) / 220000 ≈ 0.6182
      expect(result.relocation.leftOverRate).toBeCloseTo(0.6182, 2);
    });

    it("returns 0 left-over rate when salary is 0", () => {
      const result = calculateRelocation(
        makeInput({
          current: { combinedSalary: 0 },
          relocation: { combinedSalary: 0 },
        }),
      );
      expect(result.current.leftOverRate).toBe(0);
      expect(result.relocation.leftOverRate).toBe(0);
    });
  });

  describe("FI targets", () => {
    it("computes FI target from expenses / withdrawal rate", () => {
      const result = calculateRelocation(makeInput());
      // current: 60000 / 0.04 = 1500000
      expect(result.current.fiTarget).toBe(1500000);
    });

    it("includes steady-state purchase costs in relocation FI target", () => {
      const result = calculateRelocation(
        makeInput({
          largePurchases: [
            {
              name: "Home",
              purchasePrice: 500000,
              downPaymentPercent: 0.2,
              loanRate: 0.065,
              loanTermYears: 30,
              ongoingMonthlyCost: 500,
              purchaseYear: AS_OF_DATE.getFullYear(),
            },
          ],
        }),
      );
      // Relocation FI target should be higher than without purchases
      const baseResult = calculateRelocation(makeInput());
      expect(target(result.relocation.fiTarget)).toBeGreaterThan(
        target(baseResult.relocation.fiTarget),
      );
    });

    it("returns 0 FI target when withdrawal rate is 0", () => {
      const result = calculateRelocation(makeInput({ withdrawalRate: 0 }));
      expect(result.current.fiTarget).toBe(0);
      expect(result.relocation.fiTarget).toBe(0);
    });

    it("computes additional nest egg needed", () => {
      const result = calculateRelocation(makeInput());
      expect(result.additionalNestEggNeeded).toBe(
        target(result.relocation.fiTarget) - target(result.current.fiTarget),
      );
    });
  });

  describe("large purchases", () => {
    const homePurchase = {
      name: "Home",
      purchasePrice: 500000,
      downPaymentPercent: 0.2,
      loanRate: 0.065,
      loanTermYears: 30,
      ongoingMonthlyCost: 800,
      purchaseYear: AS_OF_DATE.getFullYear(),
    };

    it("all-cash purchase has no loan payments", () => {
      const result = calculateRelocation(
        makeInput({
          largePurchases: [
            {
              name: "Furniture",
              purchasePrice: 10000,
              purchaseYear: AS_OF_DATE.getFullYear(),
              // No downPaymentPercent → defaults to 1 (all-cash)
            },
          ],
        }),
      );
      // Steady state monthly is only ongoing costs (none here)
      expect(result.steadyStateMonthlyFromPurchases).toBe(0);
    });

    it("computes steady-state monthly from purchases", () => {
      const result = calculateRelocation(
        makeInput({ largePurchases: [homePurchase] }),
      );
      // Should include ongoing costs + loan payment
      expect(result.steadyStateMonthlyFromPurchases).toBeGreaterThan(800); // at least the ongoing cost
    });
  });

  describe("rounding", () => {
    it("all monetary results are rounded to cents", () => {
      const result = calculateRelocation(makeInput());
      const checkCents = (v: number) =>
        expect(Math.round(v * 100) / 100).toBe(v);

      checkCents(result.current.annualExpenses);
      checkCents(result.relocation.annualExpenses);
      checkCents(result.annualExpenseDelta);
      checkCents(result.monthlyExpenseDelta);
      checkCents(target(result.current.fiTarget));
      checkCents(target(result.relocation.fiTarget));
      checkCents(result.additionalNestEggNeeded);
    });
  });
});
