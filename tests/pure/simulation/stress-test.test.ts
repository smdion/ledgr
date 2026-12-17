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
      0.01,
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
    detectRosyAssumptions(input, 0.03, 0.01).find(
      (f) => f.field === "returnRate",
    );

  it("returns no flags when nothing is above its line", () => {
    expect(detectRosyAssumptions(null, 0.03, 0.01)).toEqual([]);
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
    const flags = detectRosyAssumptions(null, 0.02, 0.01);
    expect(flags.find((f) => f.field === "inflationRate")).toBeDefined();
  });

  it("flags salary growth > 4%", () => {
    const flags = detectRosyAssumptions(null, 0.03, 0.05);
    expect(flags.find((f) => f.field === "salaryGrowthRate")).toBeDefined();
  });

  it("flags multiple fields when multiple are rosy", () => {
    const flags = detectRosyAssumptions(above, 0.02, 0.06);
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
    expect(r.rationale).toMatch(/Trinity/i);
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
