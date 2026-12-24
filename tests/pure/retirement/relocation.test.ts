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
      annualContributions: 30000,
      employerContributions: 10000,
      combinedSalary: 200000,
      ...current,
    },
    relocation: {
      monthlyExpenses: 7000,
      annualContributions: 25000,
      employerContributions: 8000,
      combinedSalary: 220000,
      ...relocation,
    },
    largePurchases: [],
    currentAge: 30,
    retirementAge: 60,
    currentPortfolio: 200000,
    salaryGrowthRate: 0.03,
    withdrawalRate: 0.04,
    inflationRate: 0.03,
    nominalReturnRate: 0.07,
    asOfDate: AS_OF_DATE,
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
          current: {
            combinedSalary: 0,
            annualContributions: 0,
            employerContributions: 0,
          },
        }),
      );
      expect(result.current.leftOverRate).toBe(0);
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

  describe("FI age detection", () => {
    it("detects current FI age when portfolio crosses target", () => {
      const result = calculateRelocation(makeInput());
      if (result.current.fiAge !== null) {
        expect(result.current.fiAge).toBeGreaterThanOrEqual(30);
        expect(result.current.fiAge).toBeLessThan(60);
      }
    });

    it("detects relocation FI age", () => {
      const result = calculateRelocation(makeInput());
      if (result.relocation.fiAge !== null && result.current.fiAge !== null) {
        // With higher expenses, relocation FI age should be same or later
        expect(result.relocation.fiAge).toBeGreaterThanOrEqual(
          result.current.fiAge,
        );
      }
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

    it("records portfolio hit from down payment", () => {
      const result = calculateRelocation(
        makeInput({ largePurchases: [homePurchase] }),
      );
      expect(result.totalLargePurchasePortfolioHit).toBeGreaterThan(0);
    });

    it("sale proceeds offset cash outlay", () => {
      const withSale = calculateRelocation(
        makeInput({
          largePurchases: [{ ...homePurchase, saleProceeds: 150000 }],
        }),
      );
      const withoutSale = calculateRelocation(
        makeInput({ largePurchases: [homePurchase] }),
      );
      // With sale proceeds, the portfolio hit should be smaller
      expect(withSale.totalLargePurchasePortfolioHit).toBeLessThan(
        withoutSale.totalLargePurchasePortfolioHit,
      );
    });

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
      // Should have portfolio impact but steady state monthly is only ongoing costs (none here)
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

  describe("recommended portfolio and earliest relocate age", () => {
    it("grows the FI targets at the plan's rate", () => {
      // A 35% return reaches FI while prices rise 20% a year, later than at 3%.
      const fiAge = (inflationRate: number) =>
        calculateRelocation(
          makeInput({ inflationRate, nominalReturnRate: 0.35 }),
        ).current.fiAge;
      expect(fiAge(0.2)).not.toBeNull();
      expect(fiAge(0.2)).toBeGreaterThan(fiAge(0.03)!);
    });

    describe("the FI targets at December's prices", () => {
      // July 1, so half of 2025 is ahead. The target is 12 × 1,000 / 0.04 = 300,000 today.
      // Balances grow 20% a year from 255,000, and prices 10%:
      // 2025: 306,000 < 300,000 × 1.1^0.5 = 314,642.65
      // 2026: 367,200 ≥ 300,000 × 1.1^1.5 = 346,106.92
      const noSaving = {
        monthlyExpenses: 1_000,
        annualContributions: 0,
        employerContributions: 0,
      };
      const byHand = {
        asOfDate: new Date(2025, 6, 1),
        current: noSaving,
        relocation: noSaving,
        currentPortfolio: 255_000,
        inflationRate: 0.1,
        nominalReturnRate: 0.2,
      };

      it("each scenario reaches FI when its closing balance meets them", () => {
        const result = calculateRelocation(makeInput(byHand));
        expect(result.current.fiYear).toBe(2026);
        expect(result.relocation.fiYear).toBe(2026);
      });

      it("no move is safe when the one working year closes below them", () => {
        const result = calculateRelocation(
          makeInput({ ...byHand, retirementAge: 31 }),
        );
        expect(result.earliestRelocateYear).toBeNull();
        expect(result.reasons).toContainEqual({
          kind: "fi-not-reached-by-retirement",
        });
      });
    });

    it("finds earliest relocate age", () => {
      const result = calculateRelocation(makeInput());
      expect(result.earliestRelocateAge).not.toBeNull();
      if (result.earliestRelocateAge !== null) {
        expect(result.earliestRelocateAge).toBeGreaterThanOrEqual(30);
      }
    });

    it("splits by the move year, as the FI projection does: a purchase in it is on the relocation side", () => {
      // Moving stops all saving, so staying longer helps: the earliest move is a later year.
      const costly = {
        relocation: { annualContributions: 0, employerContributions: 0 },
      };
      const moveYear = calculateRelocation(
        makeInput(costly),
      ).earliestRelocateYear!;
      expect(moveYear).toBeGreaterThan(AS_OF_DATE.getFullYear());
      const small = (name: string, purchaseYear: number) => ({
        name,
        purchaseYear,
        purchasePrice: 100,
      });
      const result = calculateRelocation(
        makeInput({
          ...costly,
          largePurchases: [
            small("Before", moveYear - 1),
            small("In", moveYear),
          ],
        }),
      );
      expect(result.earliestRelocateYear).toBe(moveYear);
      // The purchase dated before the move isn't made: only the $100 in it is drawn.
      expect(result.totalLargePurchasePortfolioHit).toBe(100);
    });

    it("sets recommended portfolio", () => {
      const result = calculateRelocation(makeInput());
      expect(result.recommendedPortfolioToRelocate).toBeGreaterThan(0);
    });

    it("warns when FI target is unreachable", () => {
      const result = calculateRelocation(
        makeInput({
          currentPortfolio: 0,
          current: {
            annualContributions: 500,
            employerContributions: 0,
            combinedSalary: 30000,
          },
          relocation: {
            monthlyExpenses: 25000,
            annualContributions: 500,
            employerContributions: 0,
            combinedSalary: 30000,
          },
          retirementAge: 35,
        }),
      );
      expect(result.reasons).toEqual([
        { kind: "fi-not-reached-by-retirement" },
      ]);
      expect("warnings" in result).toBe(false);
    });
  });

  describe("zero salary edge case", () => {
    it("handles zero salary for both scenarios", () => {
      const noPay = {
        combinedSalary: 0,
        annualContributions: 0,
        employerContributions: 0,
      };
      const result = calculateRelocation(
        makeInput({ current: noPay, relocation: noPay }),
      );
      expect(result.current.leftOverRate).toBe(0);
      expect(result.relocation.leftOverRate).toBe(0);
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
      checkCents(result.totalLargePurchasePortfolioHit);
    });
  });
});
