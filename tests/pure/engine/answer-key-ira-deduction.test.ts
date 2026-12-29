/**
 * Answer key: the Traditional IRA deduction (IRC 219) in the Projection. A working year's wages
 * are read after it, so the tax on money drawn beside them is lower. Each figure is worked by
 * hand; none is read from `src/`.
 *
 * Household (`tests/pure/fixtures/two-person-household.ts`): Ann 78, Bo 65; flat 0% returns, no
 * inflation, no Social Security. Ann's Traditional IRA of 1,000,000 owes an RMD of 41,493.78
 * (÷ 24.1, Pub 590-B Table II). Brackets 10% to a top, then 30%, no deduction. The fixture's IRA
 * limit is 7,000 + 1,000 from 50.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import type { FixtureInput } from "../fixtures/engine-input";
import { withAccountId } from "../fixtures/engine-input";
import { paysInto } from "../fixtures/engine-fixtures";
import { acct, household } from "../fixtures/two-person-household";

type Spec = NonNullable<ProjectionInput["contributionSpecs"]>[number];

/** 6,000 a year into a Traditional IRA. */
const iraSpec = (personId: 1 | 2): Spec => ({
  category: "ira",
  name: "Traditional IRA",
  taxTreatment: "pre_tax",
  method: "fixed_monthly",
  value: 500,
  salaryFraction: 1,
  baseAnnual: 6_000,
  personId,
  personPayShare: 1,
  allocationPriority: 0,
  contributionAccountId: 1,
  account: paysInto(withAccountId(acct("New IRA", "ira", 0, personId))),
});

/** 5% of Ann's 120,000, 6,000, into her 401(k). */
const planSpec: Spec = {
  category: "401k",
  name: "Ann 401k",
  taxTreatment: "pre_tax",
  method: "percent_of_salary",
  value: 0.05,
  salaryFraction: 1,
  baseAnnual: 6_000,
  personId: 1,
  personPayShare: 1,
  allocationPriority: 0,
  contributionAccountId: 2,
  account: paysInto(withAccountId(acct("Ann 401k", "401k", 0, 1))),
};

/** 2026's row, brackets 10% to `top` then 30%; `range` adds a 219(g) range to the limits. */
function year0(
  top: number,
  overrides: Partial<FixtureInput>,
  range?: { start: number; end: number },
) {
  const input = household(
    [acct("Traditional IRA", "ira", 1_000_000, 1)],
    { decumulationAnnualExpenses: 40_000, ...overrides },
    {
      distributionTaxRates: {
        ...household([]).decumulationDefaults.distributionTaxRates,
        taxBrackets: [
          { threshold: 0, baseWithholding: 0, rate: 0.1 },
          { threshold: top, baseWithholding: top / 10, rate: 0.3 },
        ],
        standardDeduction: undefined,
      },
    },
  );
  const { irsLimitCaps: caps } = input;
  const limits = {
    ...caps.limits,
    ...(range && {
      ira_deduction_phaseout_start_mfj: range.start,
      ira_deduction_phaseout_end_mfj: range.end,
    }),
  };
  const row = calculateProjection({
    ...input,
    irsLimitCaps: { ...caps, limits },
  }).projectionByYear.find((y) => y.year === 2026);
  if (!row) throw new Error("no 2026 row");
  return row;
}

describe("answer key: a working year's IRA money comes off the income its draw is taxed on", () => {
  // As of March 7, Ann works on at 120,000 a year; her pay covers spending, so the RMD less its
  // own tax is reinvested. The brackets' top is 150,000.
  const working = (
    contributionSpecs: Spec[],
    range?: { start: number; end: number },
  ) => {
    const y = year0(
      150_000,
      { retirementYear: 2035, currentSalary: 120_000, contributionSpecs },
      range,
    );
    if (y.phase !== "accumulation") throw new Error("2026 isn't working");
    return { excess: y.rmd?.excessAmount ?? Number.NaN };
  };

  // Wages 120,000 − 6,000 = 114,000. The RMD: 10% × 36,000 = 3,600, then 30% × 5,493.78 =
  // 1,648.13: 5,248.13. Reinvested 36,245.65 (35,045.65 with nothing deducted).
  it("engine/IRA-1 [TAX-33] no plan at work, all 6,000 deducted: 36,245.65 reinvested", () => {
    cents(working([iraSpec(1)]), { excess: 36_245.65 });
  });

  // With 6,000 into her 401(k), wages are 114,000, halfway through 109,000–119,000: her limit of
  // 8,000 falls to 4,000. 110,000: 10% × 40,000 = 4,000, then 30% × 1,493.78 = 448.13: 4,448.13.
  it("engine/IRA-2 [TAX-33] a plan at work, halfway through the range, 4,000 deducted: 37,045.65 reinvested", () => {
    cents(working([iraSpec(1), planSpec], { start: 109_000, end: 119_000 }), {
      excess: 37_045.65,
    });
  });

  // No range in the tax data: nothing is deducted, so wages stay 114,000, as in IRA-1.
  it("engine/IRA-3 [TAX-33] a plan at work and no range stored, none deducted: 36,245.65 reinvested", () => {
    cents(working([iraSpec(1), planSpec]), { excess: 36_245.65 });
  });
});

describe("answer key: the year the household retires", () => {
  // engine/Y0W-zero-months' household: as of March 20, 9 months left; Bo (60,000) works through
  // June, Ann's pay stopped March 31. Wages January–June 60,000 with Ann's; Bo's IRA takes 6,000
  // a year, January–June: 3,000. So 57,000: 10% × 3,000 = 300, then 30% × 38,493.78 =
  // 11,548.13: 11,848.13 (12,448.13 with nothing deducted).
  it("engine/IRA-4 [TAX-33] half a year's IRA money comes off: the RMD's tax 11,848.13", () => {
    const y = year0(60_000, {
      retirementYear: 2026,
      currentSalary: 180_000,
      salaryByPerson: { 1: 120_000, 2: 60_000 },
      asOfDate: new Date(2026, 2, 20),
      retirementYearWorkMonths: { 1: 0, 2: 3 },
      contributionSpecs: [iraSpec(2)],
    });
    if (y.phase !== "decumulation") throw new Error("2026 isn't retired");
    cents({ tax: y.taxCost }, { tax: 11_848.13 });
  });
});
