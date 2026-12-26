/**
 * Unit tests for spending strategy engine modules.
 *
 * Each strategy is tested in isolation with the common SpendingStrategyInput interface.
 */
import { describe, it, expect } from "vitest";
import { applyForgoInflation } from "@/lib/pure/engine/spending-strategies/forgo-inflation";
import { applySpendingDecline } from "@/lib/pure/engine/spending-strategies/spending-decline";
import { applyConstantPercentage } from "@/lib/pure/engine/spending-strategies/constant-percentage";
import { applyEndowment } from "@/lib/pure/engine/spending-strategies/endowment";
import { applyVanguardDynamic } from "@/lib/pure/engine/spending-strategies/vanguard-dynamic";
import { applyRmdSpending } from "@/lib/pure/engine/spending-strategies/rmd-spending";
import {
  applySpendingStrategy,
  initialCrossYearState,
} from "@/lib/pure/engine/spending-strategy";
import type {
  SpendingStrategyInput,
  SpendingCrossYearState,
} from "@/lib/pure/engine/types/spending-strategy";

function makeInput(
  overrides: Partial<SpendingStrategyInput> = {},
): SpendingStrategyInput {
  return {
    projectedExpenses: 50000,
    portfolioBalance: 1000000,
    effectiveInflation: 0.03,
    cpiInflation: 0.025,
    hasBudgetOverride: false,
    expenseEndingFactor: 1,
    rmdOwners: () => [],
    yearIndex: 1,
    yearsToProjectionEnd: 30,
    age: 66,
    ssIncome: 0,
    crossYearState: initialCrossYearState(),
    ...overrides,
  };
}

function stateWith(
  overrides: Partial<SpendingCrossYearState>,
): SpendingCrossYearState {
  return { ...initialCrossYearState(), ...overrides };
}

// ---------------------------------------------------------------------------
// Forgo Inflation After Loss
// ---------------------------------------------------------------------------

describe("forgo_inflation_after_loss", () => {
  it("captures initial amount on first year", () => {
    const result = applyForgoInflation({}, makeInput());
    expect(result.projectedExpenses).toBe(50000);
    expect(result.updatedState.initialWithdrawalAmount).toBe(50000);
    expect(result.action).toBeNull();
  });

  it("does not skip inflation if budget override active", () => {
    const input = makeInput({
      projectedExpenses: 51500,
      hasBudgetOverride: true,
      crossYearState: stateWith({
        initialWithdrawalAmount: 50000,
        priorYearReturn: -0.1,
      }),
    });
    const result = applyForgoInflation({}, input);
    expect(result.projectedExpenses).toBe(51500);
    expect(result.action).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Spending Decline
// ---------------------------------------------------------------------------

describe("spending_decline", () => {
  it("captures initial amount on first year", () => {
    const result = applySpendingDecline(
      { annualDeclineRate: 0.02 },
      makeInput(),
    );
    expect(result.projectedExpenses).toBe(50000);
    expect(result.updatedState.initialWithdrawalAmount).toBe(50000);
    // decumulationYearCount is now orchestrator-managed, not strategy-managed
    expect(result.updatedState.decumulationYearCount).toBeUndefined();
  });

  it("does not manage year count (orchestrator-managed)", () => {
    const input = makeInput({
      crossYearState: stateWith({
        initialWithdrawalAmount: 50000,
        decumulationYearCount: 3,
      }),
    });
    const result = applySpendingDecline({ annualDeclineRate: 0.02 }, input);
    // decumulationYearCount is orchestrator-managed; strategy reads but doesn't write
    expect(result.updatedState.decumulationYearCount).toBeUndefined();
    // Verify it still reads the count correctly for the real decline formula
    const cpi = 0.025;
    const realDeclineFactor = (1 + cpi) * (1 - 0.02);
    const expected = 50000 * Math.pow(realDeclineFactor, 3);
    expect(result.projectedExpenses).toBeCloseTo(expected, 2);
  });

  it("an ending scales the carried amount; a trial compounds its own CPI", () => {
    // Last year 50,000 × 1.1 × 0.98 = 53,900 (a trial: CPI 10% since year 1);
    // a quarter ended, so 40,425 carried. This year CPI 20%: 40,425 × 1.2 ×
    // 0.98 = 47,539.80 (growth since year 1: 1.1 × 1.2 = 1.32).
    const result = applySpendingDecline(
      { annualDeclineRate: 0.02 },
      makeInput({
        projectedExpenses: 40_425,
        expenseEndingFactor: 0.75,
        cpiGrowthSinceStart: 1.32,
        crossYearState: stateWith({
          initialWithdrawalAmount: 50_000,
          decumulationYearCount: 2,
        }),
      }),
    );
    expect(result.projectedExpenses).toBe(47_539.8);
  });
});

// ---------------------------------------------------------------------------
// Constant Percentage
// ---------------------------------------------------------------------------

describe("constant_percentage", () => {
  it("first year sets initial amount", () => {
    const result = applyConstantPercentage(
      { withdrawalPercent: 0.05, floorPercent: 0.9 },
      makeInput(),
    );
    expect(result.projectedExpenses).toBe(50000); // 1M * 5%
    expect(result.updatedState.initialWithdrawalAmount).toBe(50000);
  });
});

// ---------------------------------------------------------------------------
// Endowment
// ---------------------------------------------------------------------------

describe("endowment", () => {
  it("first year sets initial amount and pushes balance history", () => {
    const result = applyEndowment(
      { withdrawalPercent: 0.05, rollingYears: 10, floorPercent: 0.9 },
      makeInput(),
    );
    expect(result.projectedExpenses).toBe(50000);
    expect(result.updatedState.balanceHistory).toEqual([1000000]);
  });
});

// ---------------------------------------------------------------------------
// Vanguard Dynamic
// ---------------------------------------------------------------------------

describe("vanguard_dynamic", () => {
  it("first year sets baseline (no clamping)", () => {
    const result = applyVanguardDynamic(
      { basePercent: 0.05, ceilingPercent: 0.05, floorPercent: 0.025 },
      makeInput(),
    );
    expect(result.projectedExpenses).toBe(50000);
    expect(result.updatedState.priorYearSpending).toBe(50000);
    expect(result.action).toBeNull();
  });

  it("ceiling clamps large increase", () => {
    const input = makeInput({
      portfolioBalance: 1500000, // raw = 75k, prior = 50k, ceiling = 50k * 1.05 = 52.5k
      crossYearState: stateWith({ priorYearSpending: 50000 }),
    });
    const result = applyVanguardDynamic(
      { basePercent: 0.05, ceilingPercent: 0.05, floorPercent: 0.025 },
      input,
    );
    // The ceiling holds real spending; CPI 2.5% is added on top.
    expect(result.projectedExpenses).toBeCloseTo(52500 * 1.025, 2);
    expect(result.action).toBe("ceiling_applied");
  });
});

// ---------------------------------------------------------------------------
// RMD-Based Spending
// ---------------------------------------------------------------------------

describe("rmd_spending", () => {
  /** One owner aged `age` (RMD age 73) holding the whole balance. */
  const owner = (age: number, balance = 1000000) => ({
    age,
    portfolioBalance: balance,
    rmdOwners: () => [{ balance, age, startAge: 73 }],
  });

  it("keeps the budget path through a formula year, with a loan's ending", () => {
    // Last year's budget 40,000; a line ending leaves 90%; CPI 2.5%:
    // 40,000 × 0.9 × 1.025 = 36,900, carried on, whatever the formula drew.
    const result = applyRmdSpending(
      { rmdMultiplier: 1.0 },
      makeInput({
        ...owner(74),
        projectedExpenses: 60000,
        expenseEndingFactor: 0.9,
        crossYearState: stateWith({
          decumulationYearCount: 2,
          rmdBudget: 40000,
        }),
      }),
    );
    expect(result.updatedState.rmdBudget).toBe(36900);
    expect(result.projectedExpenses).toBeCloseTo(1000000 / 25.5, 2);
  });

  it("a typed year sets the budget path", () => {
    const result = applyRmdSpending(
      { rmdMultiplier: 1.0 },
      makeInput({
        ...owner(65),
        hasBudgetOverride: true,
        projectedExpenses: 45000,
        crossYearState: stateWith({
          decumulationYearCount: 2,
          rmdBudget: 40000,
        }),
      }),
    );
    expect(result.projectedExpenses).toBe(45000);
    expect(result.updatedState.rmdBudget).toBe(45000);
  });
});

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

describe("applySpendingStrategy dispatcher", () => {
  it("fixed strategy passes through expenses unchanged", () => {
    const result = applySpendingStrategy("fixed", {}, makeInput());
    expect(result.projectedExpenses).toBe(50000);
    expect(result.action).toBeNull();
  });

  it("dispatches to constant_percentage", () => {
    const result = applySpendingStrategy(
      "constant_percentage",
      { withdrawalPercent: 0.05, floorPercent: 0.9 },
      makeInput(),
    );
    expect(result.projectedExpenses).toBe(50000); // first year: 1M * 5%
    expect(result.updatedState.initialWithdrawalAmount).toBe(50000);
  });

  it("dispatches to guyton_klinger", () => {
    const result = applySpendingStrategy(
      "guyton_klinger",
      {
        upperGuardrail: 0.8,
        lowerGuardrail: 1.2,
        increasePercent: 0.1,
        decreasePercent: 0.1,
        skipInflationAfterLoss: true,
      },
      makeInput(),
    );
    // First year: captures initial rate, no guardrail action
    expect(result.projectedExpenses).toBe(50000);
    expect(result.action).toBeNull();
    expect(result.updatedState.initialWithdrawalRate).toBe(0.05);
  });
});
