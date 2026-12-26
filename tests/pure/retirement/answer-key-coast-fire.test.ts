/**
 * Coast FIRE age, worked by hand (CALCULATIONS ENG-30; GLOSSARY: Coast FIRE).
 * The Coast age is the first age whose year has no contributions, with the
 * plan still funding every year of the Retirement budget (`assessPlan`).
 *
 * Invented household, with nothing that grows, so the age is plain arithmetic:
 * - One person, 40 in 2026, retiring at 65 (2051), planned to 95 (2081).
 * - A Roth 401(k) of $500,000; 20% of a flat $100,000 salary goes in: $20,000 a year.
 * - No growth, inflation, Social Security, match or tax on the Roth draws.
 * - A Retirement budget of $30,000 a year for the 31 years 2051-2081: $930,000.
 *
 * Contributions stop in the Coast age's year, so an age of A leaves 40..A-1
 * contributing: $500,000 + $20,000 × (A - 40) at retirement.
 * - A = 62: $940,000 covers the $930,000.
 * - A = 61: $920,000 is $10,000 short, so 2081 is not funded.
 */
import { describe, expect, it } from "vitest";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { calculateProjection } from "@/lib/pure/engine";
import {
  buildCoastFireProfileSwitches,
  findCoastFireAge,
} from "@/lib/pure/retirement/coast-fire";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import {
  makeAccumulationDefaults,
  withConsistentStart,
} from "../fixtures/engine-fixtures";
import { capsFromBaseLimits, withCapsAge } from "../../helpers/irs-limit-caps";
import { shippedTaxTables } from "../../helpers/tax-data";
import { onePerson } from "../../fixtures/engine-people";

const AS_OF = new Date("2026-01-01T12:00:00Z");
const START = 500_000;

function household(): ProjectionInput {
  const accounts = {
    "401k": {
      structure: "roth_traditional" as const,
      traditional: 0,
      roth: START,
    },
    "403b": { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
    hsa: { structure: "single_bucket" as const, balance: 0 },
    ira: { structure: "roth_traditional" as const, traditional: 0, roth: 0 },
    brokerage: { structure: "basis_tracking" as const, balance: 0, basis: 0 },
  };
  const balances = {
    preTax: 0,
    taxFree: START,
    afterTax: 0,
    afterTaxBasis: 0,
    hsa: 0,
  };
  return withConsistentStart(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        contributionRate: 0.2,
        accountSplits: { "401k": 1, "403b": 0, hsa: 0, ira: 0, brokerage: 0 },
        taxSplits: { "401k": 0, ira: 0 },
      }),
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 1,
          "403b": 0,
          ira: 0,
          brokerage: 0,
          hsa: 0,
        },
        withdrawalTaxPreference: { "401k": "roth", ira: "roth" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0,
          roth: 0,
          hsa: 0,
          brokerage: 0,
        },
      },
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge: 40,
      people: onePerson(2026 - 40),
      retirementYear: 2051,
      projectionEndYear: 2081,
      currentSalary: 100_000,
      salaryGrowthRate: 0,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: {
          "401k": 10_000_000,
          "403b": 0,
          hsa: 0,
          ira: 0,
          brokerage: 0,
        },
        catchupLimits: {},
        currentAge: 40,
      }),
      limitGrowthRate: 0,
      employerMatchRateByCategory: {
        "401k": 0,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: balances,
      startingAccountBalances: accounts,
      annualExpenses: 30_000,
      decumulationAnnualExpenses: 30_000,
      inflationRate: 0,
      returnRates: [{ label: "0%", rate: 0 }],
      socialSecurityAnnual: 0,
      ssStartAge: 67,
      asOfDate: AS_OF,
      individualAccounts: [
        {
          name: "Roth 401k",
          category: "401k",
          taxType: "taxFree",
          startingBalance: START,
          parentCategory: "Retirement",
          ownerName: "Owner",
          ownerPersonId: 1,
        },
      ],
    }),
    { startingBalances: balances, startingAccountBalances: accounts },
  );
}

/** The plan with contributions stopped from `age`'s year on. */
const stoppedAt = (input: ProjectionInput, age: number) =>
  calculateProjection({
    ...input,
    profileSwitches: buildCoastFireProfileSwitches(input, age),
  });

describe("Coast FIRE age, worked by hand", () => {
  it("retirement/CF1 [ENG-30] the Coast age is 62: $940,000 at 65 covers 31 years of $30,000", () => {
    const result = findCoastFireAge(household());
    expect(result.status).toBe("found");
    expect(result.coastFireAge).toBe(62);
  });

  it("retirement/CF2 [ENG-30] stopping at 61 leaves $920,000, $10,000 short: the plan fails", () => {
    const input = household();
    expect(assessPlan(stoppedAt(input, 61)).succeeded).toBe(false);
    expect(assessPlan(stoppedAt(input, 62)).succeeded).toBe(true);
  });
});
