import { describe, it, expect } from "vitest";
import { calculateSavings } from "@/lib/pure/savings/savings";
import type {
  SavingsInput,
  SavingsGoalInput,
} from "@/lib/pure/savings/savings.types";

function makeGoal(overrides: Partial<SavingsGoalInput> = {}): SavingsGoalInput {
  return {
    id: 1,
    name: "Test Goal",
    currentBalance: 5000,
    targetBalance: 10000,
    allocationPercent: 1.0, // 100%
    isActive: true,
    ...overrides,
  };
}

describe("calculateSavings", () => {
  const input: SavingsInput = {
    goals: [
      {
        id: 1,
        name: "Emergency Fund",
        currentBalance: 15000,
        targetBalance: 25000,
        allocationPercent: 0.5,
        isActive: true,
      },
      {
        id: 2,
        name: "Vacation",
        currentBalance: 2000,
        targetBalance: 5000,
        allocationPercent: 0.3,
        isActive: true,
      },
      {
        id: 3,
        name: "New Car",
        currentBalance: 8000,
        targetBalance: 30000,
        allocationPercent: 0.2,
        isActive: true,
      },
    ],
    monthlySavingsPool: 1500,
  };

  it("computes overall progress", () => {
    const result = calculateSavings(input);
    // Total saved: 15000 + 2000 + 8000 = 25000
    expect(result.totalSaved).toBe(25000);
  });

  it("computes monthly allocation per goal", () => {
    const result = calculateSavings(input);
    const efund = result.goals.find((g) => g.name === "Emergency Fund")!;
    // $1,500 × 50% = $750
    expect(efund.monthlyAllocation).toBe(750);
  });

  it("validates allocation percentages sum to 100%", () => {
    const bad: SavingsInput = {
      ...input,
      goals: input.goals.map((g) => ({ ...g, allocationPercent: 0.1 })),
    };
    const result = calculateSavings(bad);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings[0]).toContain("30.0%");
  });

  it("no warning when allocations sum to 100%", () => {
    const result = calculateSavings(input);
    expect(result.warnings).toHaveLength(0);
  });

  it("excludes inactive goals", () => {
    const withInactive: SavingsInput = {
      ...input,
      goals: [
        ...input.goals,
        {
          id: 4,
          name: "Paused Goal",
          currentBalance: 1000,
          targetBalance: 10000,
          allocationPercent: 0,
          isActive: false,
        },
      ],
    };
    const result = calculateSavings(withInactive);
    // Should only have 3 active goals
    expect(result.goals).toHaveLength(3);
  });
});

describe("calculateSavings — branch coverage", () => {
  it("returns empty results when all goals are inactive", () => {
    const input: SavingsInput = {
      goals: [makeGoal({ isActive: false })],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.goals).toHaveLength(0);
    expect(result.totalSaved).toBe(0);
    expect(result.warnings).toHaveLength(0);
  });

  it("returns empty results when goals array is empty", () => {
    const input: SavingsInput = {
      goals: [],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.goals).toHaveLength(0);
    expect(result.totalSaved).toBe(0);
    expect(result.warnings).toHaveLength(0);
  });

  it("warns when allocations do not sum to 100%", () => {
    const input: SavingsInput = {
      goals: [
        makeGoal({ id: 1, allocationPercent: 0.5 }),
        makeGoal({ id: 2, allocationPercent: 0.3 }),
      ],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.warnings).toContainEqual(expect.stringContaining("80.0%"));
  });

  it("does not warn when allocations sum to exactly 100%", () => {
    const input: SavingsInput = {
      goals: [
        makeGoal({ id: 1, allocationPercent: 0.6 }),
        makeGoal({ id: 2, allocationPercent: 0.4 }),
      ],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.warnings).toHaveLength(0);
  });

  it("does not warn when allocations are within tolerance (0.995)", () => {
    const input: SavingsInput = {
      goals: [makeGoal({ allocationPercent: 0.995 })],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.warnings).toHaveLength(0);
  });

  it("computes progress as currentBalance / targetBalance", () => {
    const input: SavingsInput = {
      goals: [makeGoal({ currentBalance: 3000, targetBalance: 10000 })],
      monthlySavingsPool: 500,
    };

    const result = calculateSavings(input);
    // 3000 / 10000 = 0.3
    expect(result.goals[0]!.progress).toBeCloseTo(0.3, 4);
  });

  it("handles multiple active goals correctly", () => {
    const input: SavingsInput = {
      goals: [
        makeGoal({
          id: 1,
          name: "E-Fund",
          currentBalance: 6000,
          targetBalance: 12000,
          allocationPercent: 0.5,
        }),
        makeGoal({
          id: 2,
          name: "Vacation",
          currentBalance: 1000,
          targetBalance: 5000,
          allocationPercent: 0.3,
        }),
        makeGoal({
          id: 3,
          name: "Car",
          currentBalance: 2000,
          targetBalance: 20000,
          allocationPercent: 0.2,
        }),
      ],
      monthlySavingsPool: 2000,
    };

    const result = calculateSavings(input);
    expect(result.goals).toHaveLength(3);
    expect(result.totalSaved).toBe(9000); // 6000 + 1000 + 2000

    // E-Fund: 2000 * 0.5 = $1000/mo
    const efund = result.goals.find((g) => g.name === "E-Fund")!;
    expect(efund.monthlyAllocation).toBe(1000);

    // Vacation: 2000 * 0.3 = $600/mo
    const vacation = result.goals.find((g) => g.name === "Vacation")!;
    expect(vacation.monthlyAllocation).toBe(600);

    // Car: 2000 * 0.2 = $400/mo
    const car = result.goals.find((g) => g.name === "Car")!;
    expect(car.monthlyAllocation).toBe(400);
  });

  it("excludes inactive goals from calculations", () => {
    const input: SavingsInput = {
      goals: [
        makeGoal({
          id: 1,
          name: "Active",
          currentBalance: 5000,
          isActive: true,
          allocationPercent: 1.0,
        }),
        makeGoal({
          id: 2,
          name: "Paused",
          currentBalance: 3000,
          isActive: false,
          allocationPercent: 0.5,
        }),
      ],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    expect(result.goals).toHaveLength(1);
    expect(result.goals[0]!.name).toBe("Active");
    // Only active goal counted in totalSaved
    expect(result.totalSaved).toBe(5000);
  });

  it("computes monthlyAllocation correctly with fractional percentages", () => {
    const input: SavingsInput = {
      goals: [makeGoal({ allocationPercent: 0.333 })],
      monthlySavingsPool: 3000,
    };

    const result = calculateSavings(input);
    // 3000 * 0.333 = 999, rounded to cents
    expect(result.goals[0]!.monthlyAllocation).toBeCloseTo(999, 0);
  });

  it("progress is 0 when target is 0 (safeDivide fallback)", () => {
    const input: SavingsInput = {
      goals: [makeGoal({ currentBalance: 5000, targetBalance: 0 })],
      monthlySavingsPool: 1000,
    };

    const result = calculateSavings(input);
    // safeDivide(5000, 0) is 0
    expect(result.goals[0]!.progress).toBe(0);
  });
});
