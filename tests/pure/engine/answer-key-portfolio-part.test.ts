/**
 * Answer key, a contribution slot's Portfolio part (ENG-10): a year's
 * brokerage saving is one slot, whether its accounts are Retirement or
 * Portfolio money. The contribution-rate ceiling scales retirement
 * contributions only (docs/DESIGN.md § Retirement money and Portfolio
 * money), so the slot's Portfolio part stays whole. Invented households only.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  capSpecs,
  routeFromSpecs,
  slotLimits,
} from "@/lib/pure/engine/spec-routing";
import { applyRateCeiling } from "@/lib/pure/engine/projection-year-handlers/rate-ceiling";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import {
  makeAccumulationConfig,
  makeContributionSpec,
  makeEmployerMatch,
  ON_THE_POT,
} from "../fixtures/engine-fixtures";

/** Limits far above any amount here. */
const ROOMY_LIMITS = {
  "401k_employee_limit": 1e6,
  "401k_catchup_limit": 0,
  "401k_super_catchup_limit": 0,
  ira_limit: 1e6,
  ira_catchup_limit: 0,
  hsa_individual_limit: 1e6,
  hsa_family_limit: 1e6,
  hsa_catchup_limit: 0,
};

/** A fixed brokerage amount for the year. */
const brokerageSpec = (
  contributionAccountId: number,
  amount: number,
  parentCategory: ContributionSpec["parentCategory"],
) =>
  makeContributionSpec({
    contributionAccountId,
    account: ON_THE_POT,
    category: "brokerage",
    method: "fixed_monthly",
    baseAnnual: amount,
    taxTreatment: "after_tax",
    personId: contributionAccountId,
    parentCategory,
  });

function route(specs: ContributionSpec[]) {
  const employerMatch = makeEmployerMatch();
  const capped = capSpecs(
    specs,
    {
      projectedSalary: 100_000,
      salaryBase: 100_000,
      limitGrowthFactor: () => 1,
    },
    {
      ctx: { taxYear: 2030, filingStatus: "Single", limits: ROOMY_LIMITS },
      people: [
        { id: 1, birthYear: 1990 },
        { id: 2, birthYear: 1990 },
      ],
      employerMatch,
      wagesByPerson: null,
    },
  );
  const yearLimits = slotLimits(
    capped.groupLimits,
    Object.fromEntries(
      specs.map((sp, i) => [sp.category, capped.capped[i]!.cappedAnnual]),
    ),
  );
  return routeFromSpecs(specs, capped, yearLimits, employerMatch);
}

describe("answer key: a slot's Portfolio part", () => {
  it("eng/PT-2 [ENG-10] a 5,000 rate ceiling on 10,000 into a Portfolio brokerage and 10,000 into a Retirement one: 15,000 saved", () => {
    // The ceiling, 5% of 100,000 pay, scales retirement money only: the
    // Retirement brokerage's 10,000 is cut to 5,000 and Portfolio's 10,000
    // stays whole. The slot holds 15,000, Portfolio's part 10,000 of it.
    const slots = route([
      brokerageSpec(1, 10_000, "Portfolio"),
      brokerageSpec(2, 10_000, "Retirement"),
    ]);
    applyRateCeiling(
      slots,
      { kind: "contributing", rate: 0.05 },
      100_000,
      makeAccumulationConfig({ contributionRate: 0.05 }),
      1,
    );
    const slot = slots.find((s) => s.category === "brokerage")!;
    cents(
      {
        employee: slot.employeeContrib,
        traditional: slot.traditionalContrib,
        portfolio: slot.portfolioContrib ?? 0,
      },
      { employee: 15_000, traditional: 15_000, portfolio: 10_000 },
    );
  });
});
