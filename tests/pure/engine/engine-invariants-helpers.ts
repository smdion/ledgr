/**
 * Shared setup for the engine invariant tests: the fast-check run count, seed
 * and tolerance, and the saving household of the retirement-money cases.
 */
import { paysInto } from "../fixtures/engine-fixtures";
import fc from "fast-check";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { engineInput, type FixtureInput } from "../fixtures/engine-input";
import { withAccountId } from "../fixtures/engine-input";
import { AS_OF, makeFixture, makeInput } from "../fixtures/engine-arbitraries";

export const NUM_RUNS = parseInt(process.env.FAST_CHECK_NUM_RUNS ?? "50", 10);
const SEED_SETTING = process.env.FAST_CHECK_SEED ?? "1";
if (SEED_SETTING !== "random")
  fc.configureGlobal({ seed: Number(SEED_SETTING) });
export const EPSILON = 0.011; // $0.011 rounding tolerance (cent + tiny float)

// $40k to a 401(k) (it stops at the IRS limit), $5k each to a Retirement and
// a Portfolio brokerage, no targets; no growth so the balances are pure
// contributions.
const savingAccounts: IndividualAccountInput[] = [
  {
    name: "401k",
    category: "401k",
    taxType: "preTax",
    startingBalance: 100000,
    parentCategory: "Retirement",
  },
  {
    name: "Retirement brokerage",
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: 10000,
    parentCategory: "Retirement",
  },
  {
    name: "Long-term brokerage",
    category: "brokerage",
    taxType: "afterTax",
    startingBalance: 10000,
    parentCategory: "Portfolio",
  },
];
// Each spec pays the account of its name.
const savingAccountNamed = (name: string) =>
  paysInto(withAccountId(savingAccounts.find((a) => a.name === name)!));
export const savingFixture = (): FixtureInput => ({
  ...makeFixture({
    currentAge: 40,
    retirementYear: AS_OF.getFullYear() + 25,
    currentSalary: 200000,
    salaryGrowthRate: 0,
    limitGrowthRate: 0,
    returnRates: [{ label: "0%", rate: 0 }],
    accumulationDefaults: {
      ...makeInput().accumulationDefaults,
      contributionRate: 0.5,
    },
    startingBalances: {
      preTax: 100000,
      taxFree: 0,
      afterTax: 20000,
      afterTaxBasis: 20000,
      hsa: 0,
    },
    startingAccountBalances: {
      "401k": {
        structure: "roth_traditional",
        traditional: 100000,
        roth: 0,
      },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      brokerage: {
        structure: "basis_tracking",
        balance: 20000,
        basis: 20000,
      },
    },
  }),
  contributionSpecs: (
    [
      ["401k", "401k", 40000, "pre_tax", "Retirement"],
      ["Retirement brokerage", "brokerage", 5000, "after_tax", "Retirement"],
      ["Long-term brokerage", "brokerage", 5000, "after_tax", "Portfolio"],
    ] as const
  ).map(([name, category, annual, taxTreatment, parentCategory], i) => ({
    name,
    category,
    method: "fixed_monthly" as const,
    value: annual / 12,
    salaryFraction: 1,
    baseAnnual: annual,
    taxTreatment,
    allocationPriority: 0,
    parentCategory,
    contributionAccountId: i + 1,
    account: savingAccountNamed(name),
  })),
  baseYearContributions: {
    "401k": 40000,
    "403b": 0,
    hsa: 0,
    ira: 0,
    brokerage: 10000,
  } satisfies ProjectionInput["baseYearContributions"],
  individualAccounts: savingAccounts,
});
export const savingInput = () => engineInput(savingFixture());

/** The same household with no contribution entered: it saves its 50% rate, $100,000 a year,
 *  and what the IRS limits don't hold overflows. */
export const rateSized = <T extends FixtureInput | ProjectionInput>(
  base: T,
): T => ({ ...base, contributionSpecs: [], baseYearContributions: undefined });
