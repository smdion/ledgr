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
import { firstAgeAboveShipped } from "@/lib/pure/simulation/return-rate-breakpoints";
import { readReturnRatesFile } from "@/lib/db/migrate/reference-return-rates";
import { ruleLine } from "@/lib/pure/simulation/growth-rule";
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

  it("the rosy callout points at the Weak markets row", () => {
    const [flag] = detectRosyAssumptions(
      { age: 40, rate: 0.15, shipped: 0.08, sourceName: "A source" },
      0.03,
      [],
    );
    expect(flag?.message).toContain("Weak markets");
    expect(flag?.message).not.toMatch(/conservative/i);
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

describe("firstAgeAboveShipped", () => {
  // The shipped rule's line for a plan retiring at 65.
  const shipped = ruleLine(readReturnRatesFile(), 65);

  it("never finds the shipped rates above themselves, from any age", () => {
    for (const from of [0, 19, 20, 45, 64, 65, 90])
      expect(firstAgeAboveShipped(shipped, shipped, from, 100)).toBeNull();
    // The shipped table cut to the rows in effect from 45, as the plan reads it.
    const fromFortyFive = shipped.filter((r) => r.age >= 45);
    expect(firstAgeAboveShipped(fromFortyFive, shipped, 45, 100)).toBeNull();
  });

  it("judges every age a band covers: a flat 7% at 45 passes the shipped rate at 51", () => {
    // Shipped: 7.5% at 45, 7.0% at 50, 6.9% at 51.
    expect(
      firstAgeAboveShipped([{ age: 0, rate: 0.07 }], shipped, 45, 95),
    ).toEqual({ age: 51, rate: 0.07, shipped: 0.069 });
    // A flat 5.5% never passes it: 5.5% is the rate from 65 on.
    expect(
      firstAgeAboveShipped([{ age: 0, rate: 0.055 }], shipped, 45, 95),
    ).toBeNull();
  });

  it("names the band's first age above, from today's age, with a band typed later", () => {
    const table = [
      { age: 30, rate: 0.08 },
      { age: 66, rate: 0.05 },
      { age: 75, rate: 0.095 },
    ];
    // Shipped is 8.0% at 40 (equal, not above) and 7.9% at 41.
    expect(firstAgeAboveShipped(table, shipped, 40, 95)?.age).toBe(41);
    // From 66 on only the 75 band passes.
    expect(firstAgeAboveShipped(table, shipped, 66, 95)).toEqual({
      age: 75,
      rate: 0.095,
      shipped: 0.055,
    });
    // The plan ends before that band.
    expect(firstAgeAboveShipped(table, shipped, 66, 74)).toBeNull();
  });

  it("finds nothing with no table, or before the table's first row", () => {
    expect(firstAgeAboveShipped([], shipped, 40, 95)).toBeNull();
    expect(
      firstAgeAboveShipped([{ age: 50, rate: 0.065 }], shipped, 40, 55),
    ).toBeNull();
  });
});

describe("detectRosyAssumptions", () => {
  const above = {
    age: 51,
    rate: 0.07,
    shipped: 0.069,
    sourceName: "A Published Table",
  };
  const growthFlag = (input: typeof above | null) =>
    detectRosyAssumptions(input, 0.03, []).find(
      (f) => f.field === "returnRate",
    );
  const raise = (rate: number, name: string | null = null) => ({ name, rate });
  const salaryFlag = (
    inflation: number | null,
    ...raises: { name: string | null; rate: number }[]
  ) =>
    detectRosyAssumptions(null, inflation, raises).find(
      (f) => f.field === "salaryGrowthRate",
    );

  it("returns no flags when nothing is above its line", () => {
    expect(detectRosyAssumptions(null, 0.03, [raise(0.01)])).toEqual([]);
  });

  it("names the age, both rates and what the rate is compared with", () => {
    const flag = growthFlag(above);
    expect(flag).toMatchObject({ userValue: 0.07, threshold: 0.069 });
    expect(flag?.message).toContain("age 51");
    expect(flag?.message).toContain("7.0%");
    expect(flag?.message).toContain("6.9%");
    expect(flag?.message).toContain("A Published Table");
    expect(flag?.message).toContain("Ledgr's default growth rates");
  });

  it("flags inflation < 2.5%", () => {
    const flags = detectRosyAssumptions(null, 0.02, []);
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
    const flags = detectRosyAssumptions(above, 0.02, [raise(0.06)]);
    expect(flags.length).toBe(3);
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
