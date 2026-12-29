/**
 * Tests for stress-test and withdrawal-strategy-recommendation.
 * Two small modules tested together since they're all UI-feeding helpers.
 */
import { describe, it, expect } from "vitest";
import {
  getStressTestScenarios,
  shiftGrowthRates,
  detectRosyAssumptions,
  returnTableRange,
  shiftedRange,
} from "@/lib/pure/simulation/stress-test";
import {
  recommendWithdrawalStrategy,
  type PlanCharacteristics,
} from "@/lib/pure/retirement/withdrawal-strategy-recommendation";

// ── Stress test parameter sets ──────────────────────────────────────

describe("stress scenarios", () => {
  it("are Weak markets then Strong markets, 2 points below and above the plan", () => {
    expect(
      getStressTestScenarios().map((s) => [s.key, s.label, s.growthShift]),
    ).toEqual([
      ["weak", "Weak markets", -0.02],
      ["strong", "Strong markets", 0.02],
    ]);
  });

  it("no label or description names a glide path", () => {
    for (const s of getStressTestScenarios()) {
      expect(`${s.label} ${s.description}`).not.toMatch(/conservative/i);
    }
  });
});

describe("shiftGrowthRates", () => {
  it("moves every band by the shift and keeps its other fields", () => {
    expect(
      shiftGrowthRates(
        [
          { label: "Age 40", rate: 0.07 },
          { label: "Age 66", rate: 0.055 },
        ],
        -0.02,
      ),
    ).toEqual([
      { label: "Age 40", rate: 0.05 },
      { label: "Age 66", rate: 0.035 },
    ]);
  });
});

describe("returnTableRange", () => {
  it("gives the table's lowest and highest return, or null for no band", () => {
    expect(
      returnTableRange([
        { age: 40, rate: 0.07 },
        { age: 66, rate: 0.05 },
        { age: 75, rate: 0.06 },
      ]),
    ).toEqual({ low: 0.05, high: 0.07 });
    expect(returnTableRange([])).toBeNull();
  });
});

describe("shiftedRange", () => {
  it("moves both ends of the range by the row's shift", () => {
    const moved = shiftedRange({ low: 0.05, high: 0.07 }, -0.02);
    expect(moved.low).toBeCloseTo(0.03, 10);
    expect(moved.high).toBeCloseTo(0.05, 10);
    expect(shiftedRange({ low: 0.06, high: 0.06 }, 0)).toEqual({
      low: 0.06,
      high: 0.06,
    });
  });
});

describe("detectRosyAssumptions", () => {
  const raise = (rate: number, name: string | null = null) => ({ name, rate });
  const salaryFlag = (
    inflation: number | null,
    ...raises: { name: string | null; rate: number }[]
  ) =>
    detectRosyAssumptions(inflation, raises).find(
      (f) => f.field === "salaryGrowthRate",
    );

  it("returns no flags when nothing is above its line", () => {
    expect(detectRosyAssumptions(0.03, [raise(0.01)])).toEqual([]);
  });

  it("flags inflation < 2.5%", () => {
    const flags = detectRosyAssumptions(0.02, []);
    expect(flags.find((f) => f.field === "inflationRate")).toBeDefined();
  });

  it("judges salary growth after the plan's inflation, above 2% a year", () => {
    // 4.5% at 2% inflation: 1.045 / 1.02 − 1 = 2.45%. At 3%: 1.46%.
    const flag = salaryFlag(0.02, raise(0.045));
    expect(flag?.userValue).toBeCloseTo(0.02451, 5);
    expect(flag?.threshold).toBe(0.02);
    expect(salaryFlag(0.03, raise(0.045))).toBeUndefined();
  });

  it("doesn't flag a raise of exactly 2% after inflation", () => {
    // 1.0506 / 1.03 = 1.02.
    expect(salaryFlag(0.03, raise(0.0506))).toBeUndefined();
    expect(salaryFlag(0.03, raise(0.0507))).toBeDefined();
  });

  it("never flags a raise that follows inflation, however high", () => {
    for (const rate of [-0.02, 0, 0.03, 0.08, 0.2])
      expect(salaryFlag(rate, raise(rate))).toBeUndefined();
  });

  it("raises no salary flag without an inflation or a raise", () => {
    expect(salaryFlag(null, raise(0.1))).toBeUndefined();
    expect(salaryFlag(NaN, raise(0.1))).toBeUndefined();
    expect(salaryFlag(0.03)).toBeUndefined();
  });

  it("judges against the inflation the projection runs", () => {
    // 1.25 / 1.2 − 1 = 4.17%.
    expect(salaryFlag(0.2, raise(0.25))?.message).toContain(
      "25.00% a year is 4.17% a year after the plan's 20.00% inflation",
    );
  });

  it("says what it compares, and names each person above the line", () => {
    expect(salaryFlag(0.03, raise(0.0525))?.message).toContain(
      "Your salary growth of 5.25% a year is 2.18% a year after the plan's 3.00% inflation. " +
        "Ledgr flags salary growth above 2% a year after inflation.",
    );
    const flag = salaryFlag(
      0.03,
      raise(0.06, "Alex"),
      raise(0.03, "Sam"),
      raise(0.07, "Robin"),
    );
    expect(flag?.message).toContain("Alex's salary growth of 6.00%");
    expect(flag?.message).toContain("Robin's salary growth of 7.00%");
    expect(flag?.message).not.toContain("Sam");
    expect(flag?.userValue).toBeCloseTo(1.07 / 1.03 - 1, 10);
  });

  it("flags multiple fields when multiple are rosy", () => {
    const flags = detectRosyAssumptions(0.02, [raise(0.06)]);
    expect(flags.length).toBe(2);
  });
});

// ── Withdrawal strategy recommendation ──────────────────────────────

describe("recommendWithdrawalStrategy", () => {
  const base: PlanCharacteristics = {
    retirementHorizonYears: 30,
    hasBudgetLink: false,
    hasSocialSecurity: true,
    mostlyTaxAdvantaged: true,
  };

  it("recommends Guyton-Klinger for ≥30 year horizons", () => {
    const r = recommendWithdrawalStrategy({
      ...base,
      retirementHorizonYears: 35,
    });
    expect(r.strategy).toBe("guyton_klinger");
    expect(r.rationale).toMatch(/sequence/i);
  });

  it("recommends Vanguard Dynamic for 20-29 years + budget link", () => {
    const r = recommendWithdrawalStrategy({
      ...base,
      retirementHorizonYears: 25,
      hasBudgetLink: true,
    });
    expect(r.strategy).toBe("vanguard_dynamic");
  });

  it("recommends Guyton-Klinger for 20-29 years without budget link", () => {
    const r = recommendWithdrawalStrategy({
      ...base,
      retirementHorizonYears: 25,
      hasBudgetLink: false,
    });
    expect(r.strategy).toBe("guyton_klinger");
    expect(r.rationale).toMatch(/budget/i);
  });

  it("recommends Fixed for short horizons (<20 years)", () => {
    const r = recommendWithdrawalStrategy({
      ...base,
      retirementHorizonYears: 15,
    });
    expect(r.strategy).toBe("fixed");
    expect(r.rationale).toMatch(/Retirement budget/);
  });

  it("returns a label and rationale for every recommendation", () => {
    for (const horizon of [10, 20, 25, 30, 40]) {
      const r = recommendWithdrawalStrategy({
        ...base,
        retirementHorizonYears: horizon,
      });
      expect(r.label).toBeTruthy();
      expect(r.rationale.length).toBeGreaterThan(20);
    }
  });
});
