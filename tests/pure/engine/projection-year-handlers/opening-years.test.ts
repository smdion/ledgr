/**
 * The plan's opening year, run again until its senior deduction is the one its
 * own MAGI gives. The figures through the whole engine are the answer key's
 * TAX-22 cases; here the year is a stand-in, so its MAGI can jump.
 */
import { describe, expect, it } from "vitest";
import { validateEngineInputs } from "@/lib/pure/engine/input-validation";
import { resolveLumpSums } from "@/lib/pure/engine/lump-sum-targets";
import { buildProjectionContext } from "@/lib/pure/engine/projection-year-handlers/context";
import { deductionsOnMagi } from "@/lib/pure/engine/projection-year-handlers/deductions-on-magi";
import { runOpeningYears } from "@/lib/pure/engine/projection-year-handlers/opening-years";
import { household } from "../../fixtures/two-person-household";
import { IRA, taxRates } from "../answer-key-behaviors-helpers";

/** Ann 78 and Bo 65, joint: 6,000 each, less 6% of MAGI over 150,000. */
const input = household(
  IRA(),
  {},
  taxRates({
    standardDeduction: 30_000,
    additionalStdDeduction65PerSenior: 1_000,
    obbbaSeniorDeductionPerPerson: 6_000,
    obbbaSeniorPhaseoutStart: 150_000,
    obbbaSeniorPhaseoutRate: 0.06,
    obbbaSeniorSunsetYear: 2028,
  }),
);
const { targets, byYear } = resolveLumpSums(input);
const ctx = {
  ...buildProjectionContext(input, validateEngineInputs(input, [])),
  lumpSumTargets: targets,
  lumpSumsByYear: byYear,
};

/** The opening year when its MAGI is `magiOn` the deduction it takes. */
function opened(magiOn: (deduction: number) => number) {
  const tried: number[] = [];
  const { state, next } = runOpeningYears(
    () => ctx,
    (running, yearIndex) => {
      tried.push(running.openingSeniorDeduction);
      running.taxYears.set(2026 + yearIndex, {
        wages: magiOn(running.openingSeniorDeduction),
        traditionalDraws: 0,
        rothConversions: 0,
        rothTaxableGrowth: 0,
        realizedGains: 0,
        socialSecurity: { gross: 0, taxable: 0 },
      });
    },
  );
  return { taken: state.openingSeniorDeduction, next, tried };
}

describe("runOpeningYears", () => {
  it("runs once when the whole deduction holds", () => {
    expect(opened(() => 150_000)).toEqual({
      taken: 12_000,
      next: 1,
      tried: [12_000],
    });
  });

  it("runs twice when the MAGI doesn't move with the deduction", () => {
    // 12,000 − 12% × 50,000 = 6,000; past 250,000 none is left.
    expect(opened(() => 200_000).tried).toEqual([12_000, 6_000]);
    expect(opened(() => 300_000).tried).toEqual([12_000, 0]);
  });

  it("keeps the closest of six runs when the MAGI jumps and none settles", () => {
    // Above a 5,000 deduction the year is due none, at or below it 12,000.
    // The runs close in on 5,000: 5,142.86, the fifth, is off by the least.
    const { taken, tried } = opened((d) => (d > 5_000 ? 300_000 : 100_000));
    expect(tried).toHaveLength(6);
    expect(taken).toBeCloseTo(5_142.86, 2);
    expect(taken).toBe(tried[4]);
  });
});

describe("deductionsOnMagi", () => {
  it("adds each person 65+ and phases the senior deduction out on the MAGI", () => {
    const rates = input.decumulationDefaults.distributionTaxRates;
    const of = { year: 2026, age: 78, taxRates: rates };
    expect(deductionsOnMagi(input, of, 200_000)).toMatchObject({
      standardDeduction: 32_000,
      seniorDeduction: 6_000,
    });
    expect(
      deductionsOnMagi(input, { ...of, year: 2029 }, 0).seniorDeduction,
    ).toBe(0);
  });
});
