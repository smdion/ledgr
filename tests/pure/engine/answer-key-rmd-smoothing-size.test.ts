/**
 * Answer key, how much RMD smoothing asks to convert (RET-08, owner design): the Traditional
 * money the first RMD year will hold past what the plan will draw that year × the divisor, spread
 * over the years left. Every figure is worked by hand, never read from `src/`.
 *
 * Order of a year: it draws, converts, then grows. The first RMD, three years on here, is the
 * prior year-end balance ÷ 26.5 (26 CFR § 1.401(a)(9)-9(c), age 73). So this year's growth and
 * two more come before it, and two draws.
 *
 * Household: Ann, born January 1956 (70 in 2026, first RMD in 2029), retired, all her money in a
 * Traditional IRA, as of January 1. Draws aren't raised for tax. A year's target is what it
 * converted and what it couldn't. An invented household.
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { onePerson } from "../../fixtures/engine-people";
import { shippedTaxTables } from "../../helpers/tax-data";
import { acct, household } from "../fixtures/two-person-household";

const NO_TAX_IN_DRAW = {
  rothBracketOverlay: true,
  ...shippedTaxTables(),
  traditionalFallbackRate: 0,
  roth: 0,
  hsa: 0,
  brokerage: 0,
  grossUpForTaxes: false,
};

/** Ann's benefit from January of the year she reaches `startAge`. */
const benefit = (annualAmount: number, startAge: number) => [
  {
    personId: 1,
    personName: "Ann",
    birthYear: 1956,
    startAge,
    annualAmount,
  },
];

/** 2026's target, with `left` in the IRA after the year's draw of `draw`. */
function target(
  { left, draw }: { left: number; draw: number },
  overrides: Parameters<typeof household>[1],
  strategy: Partial<ProjectionInput["decumulationDefaults"]> = {},
) {
  const [year] = calculateProjection(
    household(
      [acct("Traditional IRA", "ira", left + draw, 1)],
      {
        people: onePerson(1956),
        perPersonBirthYears: [1956],
        socialSecurityEntries: [],
        asOfDate: new Date(2026, 0, 1),
        currentAge: 70,
        birthYear: 1956,
        ...overrides,
      },
      {
        withdrawalStrategy: "fixed",
        rmdSmoothingEnabled: true,
        distributionTaxRates: NO_TAX_IN_DRAW,
        ...strategy,
      },
    ),
  ).projectionByYear;
  if (year?.phase !== "decumulation") throw new Error("2026 isn't retired");
  expect(year.totalWithdrawal).toBeCloseTo(draw, 2);
  return year.rothConversionAmount + (year.rmdSmoothingShortfall ?? 0);
}

describe("RMD smoothing's target", () => {
  it("ret/SMOOTH-1 [RET-08] every year grows, this one too, and the draw rises by the raise", () => {
    // Draws 81,600, 83,232, then 84,896.64 in the first RMD year.
    // 5,000,000 × 1.05 − 81,600 = 5,168,400; × 1.05 − 83,232 = 5,343,588; × 1.05 = 5,610,767.40.
    // It allows 84,896.64 × 26.5 = 2,249,760.96. The rest, 3,361,006.44, over 3 years.
    expect(
      target(
        { left: 5_000_000, draw: 80_000 },
        {
          decumulationAnnualExpenses: 80_000,
          postRetirementRaise: 0.02,
          returnRates: [{ label: "0", rate: 0.05 }],
        },
      ),
    ).toBeCloseTo(1_120_335.48, 2);
  });

  it("ret/SMOOTH-2 [RET-08] Social Security that starts before the first RMD lowers the draws", () => {
    // 30,000 a year from 2028. Draws 80,000 in 2027 and 50,000 in 2028: 1,870,000 is left.
    // 2029 draws 50,000, so 1,325,000 is allowed. 545,000 over 3 years.
    expect(
      target(
        { left: 2_000_000, draw: 80_000 },
        {
          decumulationAnnualExpenses: 80_000,
          socialSecurityEntries: benefit(30_000, 72),
        },
      ),
    ).toBeCloseTo(181_666.67, 2);
  });

  it("ret/SMOOTH-3 [RET-08] Social Security past spending leaves no draw, so every dollar is an excess", () => {
    // 100,000 a year from 2028. 2027 draws 80,000, then nothing: 1,920,000 over 3 years.
    expect(
      target(
        { left: 2_000_000, draw: 80_000 },
        {
          decumulationAnnualExpenses: 80_000,
          socialSecurityEntries: benefit(100_000, 72),
        },
      ),
    ).toBeCloseTo(640_000, 2);
  });

  it("ret/SMOOTH-4 [RET-08] Social Security already paid stays flat while spending takes the raise", () => {
    // 30,000 a year now, 80,000 of spending, a 3% raise, no inflation. Draws 82,400 − 30,000 =
    // 52,400, 84,872 − 30,000 = 54,872, then 87,418.16 − 30,000 = 57,418.16.
    // 2,000,000 − 107,272 = 1,892,728, less 57,418.16 × 26.5 = 1,521,581.24: 371,146.76 over 3.
    expect(
      target(
        { left: 2_000_000, draw: 50_000 },
        {
          decumulationAnnualExpenses: 80_000,
          postRetirementRaise: 0.03,
          socialSecurityEntries: benefit(30_000, 69),
        },
      ),
    ).toBeCloseTo(123_715.59, 2);
  });

  it("ret/SMOOTH-5 [RET-08] a part first year grows for its months left only", () => {
    // As of July 1: half of the 80,000 is drawn. 2026 grows √1.21 = 1.1, then 21% a year.
    // 2,000,000 × 1.1 − 80,000 = 2,120,000; × 1.21 − 80,000 = 2,485,200; × 1.21 = 3,007,092.
    // Less 80,000 × 26.5 = 2,120,000: 887,092 over 3 years.
    expect(
      target(
        { left: 2_000_000, draw: 40_000 },
        {
          decumulationAnnualExpenses: 80_000,
          asOfDate: new Date(2026, 6, 1),
          returnRates: [{ label: "0", rate: 0.21 }],
        },
      ),
    ).toBeCloseTo(295_697.33, 2);
  });

  it("ret/SMOOTH-6 [RET-08] a part first year counts the Social Security it was paid at its yearly rate", () => {
    // As of July 1, 30,000 a year from January 2026: 15,000 paid of the half year's 40,000, so
    // 25,000 is drawn, 50,000 a year. 2,000,000 − 100,000 = 1,900,000, less 50,000 × 26.5 =
    // 1,325,000: 575,000 over 3 years.
    expect(
      target(
        { left: 2_000_000, draw: 25_000 },
        {
          decumulationAnnualExpenses: 80_000,
          asOfDate: new Date(2026, 6, 1),
          socialSecurityEntries: benefit(30_000, 70),
        },
      ),
    ).toBeCloseTo(191_666.67, 2);
  });

  it("ret/SMOOTH-9 [RET-08] a part first year counts only the months of Social Security it was paid", () => {
    // As of July 1, born in October: 30,000 a year from October 2026, so 7,500 is paid of the
    // half year's 40,000 and 32,500 is drawn. Together that is 80,000 a year. Every later year
    // draws 50,000: the same 191,666.67 as ret/SMOOTH-6.
    expect(
      target(
        { left: 2_000_000, draw: 32_500 },
        {
          people: [{ ...onePerson(1956)[0]!, birthMonth: 10 }],
          decumulationAnnualExpenses: 80_000,
          asOfDate: new Date(2026, 6, 1),
          socialSecurityEntries: benefit(30_000, 70),
        },
      ),
    ).toBeCloseTo(191_666.67, 2);
  });

  it("ret/SMOOTH-7 [RET-08] Social Security past spending now is no draw later either", () => {
    // 100,000 a year now against 80,000 of spending: nothing is drawn, so 2,000,000 over 3 years.
    expect(
      target(
        { left: 2_000_000, draw: 0 },
        {
          decumulationAnnualExpenses: 80_000,
          socialSecurityEntries: benefit(100_000, 69),
        },
      ),
    ).toBeCloseTo(666_666.67, 2);
  });

  it("ret/SMOOTH-10 [RET-08] a Simulation trial asks for what it expects, not what its own returns bring", () => {
    // It expects 0% a year. 2,000,000 less two draws of 40,000 is 1,920,000. 2029's 40,000
    // allows 1,060,000. 860,000 over 3 years, whether the trial earns 20% or loses it.
    for (const own of [0.2, -0.2])
      expect(
        target(
          { left: 2_000_000, draw: 40_000 },
          {
            returnRates: [{ label: "0", rate: own }],
            forecastReturns: new Map([[70, 0]]),
          },
        ),
      ).toBeCloseTo(286_666.67, 2);
  });

  it("ret/SMOOTH-8 [RET-08] a draw sized on the balance keeps Social Security on top of it", () => {
    // A tenth of the balance each year, whatever Social Security pays. 1,800,000 is left after
    // 2026's draw. 2027 draws 180,000 and 2028 162,000: 1,458,000. 2029 draws 145,800, which
    // allows 3,863,700, so nothing is asked for, with Social Security or without.
    const tenth = {
      withdrawalStrategy: "constant_percentage",
      strategyParams: {
        constant_percentage: { withdrawalPercent: 0.1, floorPercent: 0 },
      },
    } as const;
    expect(
      target(
        { left: 1_800_000, draw: 200_000 },
        { socialSecurityEntries: benefit(150_000, 72) },
        tenth,
      ),
    ).toBe(0);
  });
});
