/**
 * The shared input and metrics of the engine-snapshot parts
 * (`engine-snapshot*.test.ts`): one default household, a budget-change
 * helper and the metrics each part snapshots.
 */
import {
  withConsistentStart,
  makeAccumulationDefaults,
} from "../fixtures/engine-fixtures";
import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { capsFromBaseLimits, withCapsAge } from "../../helpers/irs-limit-caps";
import { shippedTaxTables } from "../../helpers/tax-data";
import { onePerson } from "../../fixtures/engine-people";
import type { FixtureInput } from "../fixtures/engine-input";

export const AS_OF = new Date("2025-03-07");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal valid engine input with sensible defaults. */
export function makeInput(
  overrides: Partial<FixtureInput> = {},
): ProjectionInput {
  // The one person is the age the fixture states.
  const currentAge = overrides.currentAge ?? 35;
  return withConsistentStart(
    withCapsAge({
      budgetContributionLines: 0,
      accumulationDefaults: makeAccumulationDefaults({
        accountSplits: {
          "401k": 0.4,
          "403b": 0,
          hsa: 0.1,
          ira: 0.15,
          brokerage: 0.35,
        },
      }),
      decumulationDefaults: {
        withdrawalRate: 0.04,
        withdrawalRoutingMode: "waterfall",
        withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
        withdrawalSplits: {
          "401k": 0.35,
          "403b": 0,
          ira: 0.25,
          brokerage: 0.3,
          hsa: 0.1,
        },
        withdrawalTaxPreference: { "401k": "traditional", ira: "traditional" },
        distributionTaxRates: {
          rothBracketOverlay: true,
          ...shippedTaxTables(),
          traditionalFallbackRate: 0.22,
          roth: 0,
          hsa: 0,
          brokerage: 0.15,
        },
      },
      accumulationOverrides: [],
      decumulationOverrides: [],
      currentAge,
      people: onePerson(AS_OF.getFullYear() - currentAge),
      retirementYear: AS_OF.getFullYear() + 30,
      projectionEndYear: AS_OF.getFullYear() + 55,
      currentSalary: 150000,
      salaryGrowthRate: 0.03,
      salaryCap: null,
      salaryOverrides: [],
      budgetOverrides: [],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: {
          "401k": 23500,
          "403b": 23500,
          hsa: 4300,
          ira: 7000,
          brokerage: 0,
        },
        catchupLimits: {
          "401k": 7500,
          ira: 1000,
          hsa: 1000,
          "401k_super": 11250,
        },
        currentAge: 35,
      }),
      limitGrowthRate: 0.02,

      employerMatchRateByCategory: {
        "401k": 0.03,
        "403b": 0,
        hsa: 0,
        ira: 0,
        brokerage: 0,
      },
      startingBalances: {
        preTax: 110000,
        taxFree: 40000,
        afterTax: 30000,
        afterTaxBasis: 20000,
        hsa: 15000,
      },
      startingAccountBalances: {
        "401k": {
          structure: "roth_traditional",
          traditional: 80000,
          roth: 20000,
        },
        "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
        hsa: { structure: "single_bucket", balance: 15000 },
        ira: { structure: "roth_traditional", traditional: 30000, roth: 20000 },
        brokerage: {
          structure: "basis_tracking",
          balance: 30000,
          basis: 20000,
        },
      },
      annualExpenses: 72000,
      decumulationAnnualExpenses: 72000,
      inflationRate: 0.025,
      returnRates: [{ label: "7%", rate: 0.07 }],
      socialSecurityAnnual: 36000,
      ssStartAge: 67,
      asOfDate: AS_OF,
      ...overrides,
    }),
    overrides,
  );
}

// Round all numbers in an object to avoid floating-point noise
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function roundDeep(obj: unknown, decimals = 2): any {
  if (typeof obj === "number")
    return Math.round(obj * 10 ** decimals) / 10 ** decimals;
  if (Array.isArray(obj)) return obj.map((v) => roundDeep(v, decimals));
  if (obj !== null && typeof obj === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      result[k] = roundDeep(v, decimals);
    }
    return result;
  }
  return obj;
}

/** Extract key metrics from engine result for snapshot comparison. */
/** A monthly figure grown at `rate` from the year after `from` to the
 *  retirement year, stated in today's dollars: the Retirement budget a
 *  fixture with a budget change for `from` gives. */
export function carriedBudget(
  monthly: number,
  from: number,
  retirementYear: number,
  rate: number,
): number {
  let nominal = monthly * 12;
  for (let y = from + 1; y <= retirementYear; y++) nominal *= 1 + rate;
  return nominal / Math.pow(1 + rate, retirementYear - AS_OF.getFullYear());
}

export function extractMetrics(result: ReturnType<typeof calculateProjection>) {
  const years = result.projectionByYear;
  const firstYear = years[0];
  const retirementYear = years.find((y) => y.phase === "decumulation");
  const lastYear = years[years.length - 1];

  return roundDeep({
    // Summary metrics
    firstOverflowYear: result.firstOverflowYear,
    firstOverflowAge: result.firstOverflowAge,
    firstOverflowAmount: result.firstOverflowAmount,
    retirementDepletionYear: result.retirementDepletionYear,
    retirementDepletionAge: result.retirementDepletionAge,
    sustainableWithdrawal: result.sustainableWithdrawal,
    accountDepletions: result.accountDepletions,
    warningCount: result.warnings.length,

    // Year 0 (base year)
    year0: firstYear
      ? {
          phase: firstYear.phase,
          allAccountsBalance: firstYear.allAccountsBalance,
          ...(firstYear.phase === "accumulation"
            ? {
                totalEmployee: firstYear.totalEmployee,
                totalEmployer: firstYear.totalEmployer,
                projectedSalary: firstYear.projectedSalary,
                slotCount: firstYear.slots?.length ?? 0,
              }
            : {
                projectedExpenses: firstYear.projectedExpenses,
                totalWithdrawal: firstYear.totalWithdrawal,
              }),
        }
      : null,

    // Retirement year (first decumulation year)
    retirementYear:
      retirementYear && retirementYear.phase === "decumulation"
        ? {
            age: retirementYear.age,
            allAccountsBalance: retirementYear.allAccountsBalance,
            totalWithdrawal: retirementYear.totalWithdrawal,
            projectedExpenses: retirementYear.projectedExpenses,
          }
        : null,

    // Final year
    finalYear: lastYear
      ? {
          age: lastYear.age,
          allAccountsBalance: lastYear.allAccountsBalance,
        }
      : null,

    // Total years projected
    totalYears: years.length,
  });
}
