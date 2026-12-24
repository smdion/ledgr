/**
 * Answer key, the Dashboard's Retirement card [HH-76]. Worked by hand from one made-up
 * household: Alex, 40, retires at 65, plans to 90.
 *
 * Retirement accounts: a 401(k) ($20,000 a year, $5,000 match), an IRA ($6,000), a brokerage
 * account ($3,000) and an HSA with no stored parent, which counts as Retirement ($4,000,
 * $500 match). A second brokerage account is Portfolio money ($9,000), so the card leaves it out.
 *
 * - Own contributions: 20,000 + 6,000 + 3,000 + 4,000 = 33,000. Match: 5,000 + 500 = 5,500.
 * - Limits: 24,500 + 7,500 + 8,750 = 40,750. A brokerage account has no limit, so
 *   20,000 + 6,000 + 4,000 = 30,000 counts against them, and 10,750 of room is left.
 * - Retirement money today: 100,000 + 50,000 + 10,000 + 5,000 = 165,000.
 */
import { describe, expect, it } from "vitest";
import { retirementFigures } from "@/lib/pure/retirement/retirement-card-figures";
import type { NestEggPoint } from "@/lib/pure/retirement/shown-nest-egg";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { accountBalancesFromTaxBuckets } from "../fixtures/tax-bucket-split";
import { withSliceTotals } from "../../fixtures/year-slices";
import { cents } from "../../fixtures/answer-key";

const none = { preTax: 0, taxFree: 0, hsa: 0, afterTax: 0, afterTaxBasis: 0 };
const firstYear = withSliceTotals({
  year: 2026,
  age: 40,
  phase: "accumulation",
  individualAccountBalances: [],
  balanceByTaxType: none,
  balanceByAccount: accountBalancesFromTaxBuckets(none),
  allAccountsBalance: 0,
  slots: [],
  // eslint-disable-next-line no-restricted-syntax -- a year with only the fields the figures read
} as unknown as EngineYearProjection);

const alex: Parameters<typeof retirementFigures>[0] = {
  result: { projectionByYear: [firstYear], sustainableWithdrawal: 0 },
  settings: { retirementAge: 65, endAge: 90 },
  irsGroupLimits: { "401k": 24_500, ira: 7_500, hsa: 8_750 },
  portfolioByTaxTypeByParentCat: {
    Retirement: {
      preTax: 100_000,
      taxFree: 50_000,
      hsa: 10_000,
      afterTax: 5_000,
    },
    Portfolio: { preTax: 0, taxFree: 0, hsa: 0, afterTax: 40_000 },
  },
  contributionSpecs: [
    {
      category: "401k",
      parentCategory: "Retirement",
      baseAnnual: 20_000,
      matchAnnual: 5_000,
    },
    {
      category: "ira",
      parentCategory: "Retirement",
      baseAnnual: 6_000,
      matchAnnual: 0,
    },
    {
      category: "brokerage",
      parentCategory: "Retirement",
      baseAnnual: 3_000,
      matchAnnual: 0,
    },
    {
      category: "hsa",
      parentCategory: null,
      baseAnnual: 4_000,
      matchAnnual: 500,
    },
    {
      category: "brokerage",
      parentCategory: "Portfolio",
      baseAnnual: 9_000,
      matchAnnual: 0,
    },
  ],
  decumulationExpenses: 60_000,
};

/** The nest egg reading at 65 (2051): $900,000 in today's dollars at fixed returns. */
const at65: NestEggPoint = {
  age: 65,
  year: 2051,
  when: { year: 2051, ages: [], label: "2051" },
  baseline: { today: 900_000, nominal: 1_800_000 },
  simulated: null,
};

describe("retirementFigures", () => {
  it("ret/CARD1 [HH-76]: contributions, limit room, money today and nest egg", () => {
    const card = retirementFigures(alex, 40, at65);
    cents(
      {
        own: card.annualContributions,
        match: card.employerContributions,
        withMatch: card.totalWithMatch,
        room: card.taxAdvSpace,
        today: card.portfolioTotal,
        nestEgg: card.nestEggDisplay.baseline,
        years: card.yearsToRetirement,
      },
      {
        own: 33_000,
        match: 5_500,
        withMatch: 38_500,
        room: 10_750,
        today: 165_000,
        nestEgg: 900_000,
        years: 25,
      },
    );
    expect(card.nestEggAge).toBe(65);
  });

  it("leads with the Simulation's range when the reading has one", () => {
    const range = { median: 950_000, low: 700_000, high: 1_200_000 };
    const simulated = { today: range, nominal: range };
    expect(
      retirementFigures(alex, 40, { ...at65, simulated }).nestEggDisplay,
    ).toEqual({ kind: "simulated", ...range, baseline: 900_000 });
  });

  it("already retired: no years left, and the nest egg is this year's", () => {
    const settings = { retirementAge: 38, endAge: 90 };
    const card = retirementFigures({ ...alex, settings }, 40, at65);
    expect(card.yearsToRetirement).toBe(0);
    expect(card.nestEggAge).toBe(40);
  });

  it("over the limits: no room, never a negative one", () => {
    const irsGroupLimits = { "401k": 24_500 };
    expect(
      retirementFigures({ ...alex, irsGroupLimits }, 40, at65).taxAdvSpace,
    ).toBe(0);
  });

  it("with no projected year at the retirement age, shows today's money", () => {
    const noRow = { ...at65, baseline: null };
    const shown = { kind: "baseline", baseline: 165_000 };
    expect(retirementFigures(alex, 40, noRow).nestEggDisplay).toEqual(shown);
    expect(retirementFigures(alex, 40, null).nestEggDisplay).toEqual(shown);
  });
});
