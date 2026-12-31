import { describe, it, expect } from "vitest";
import { cents } from "../../fixtures/answer-key";
import {
  routeFromSpecs,
  capSpecs,
  slotLimits,
} from "@/lib/pure/engine/spec-routing";
import {
  makeIndKey,
  specKeyOf,
} from "@/lib/pure/engine/individual-accounts/ledger";
import { decumulationPortfolioContributions } from "@/lib/pure/engine/projection-year-handlers/portfolio-contributions";
import { contributionGrowth } from "@/lib/pure/engine";
import { setsItsDollars } from "@/lib/pure/engine/contribution-projection";
import { decumulationSpecContributions } from "@/lib/pure/engine/projection-year-handlers/decumulation-spec-contributions";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import {
  makeEmployerMatch,
  makeContributionSpec,
  makeIndividualAccount,
  ON_THE_POT,
  paysInto,
  retiredYearSetup,
} from "../fixtures/engine-fixtures";
import { capsFromBaseLimits } from "../../helpers/irs-limit-caps";

/** The IRA's 7,000 limit and no catch-up, for the retirement report's year caps. */
const IRA_CAPS = capsFromBaseLimits({ baseLimits: { ira: 7_000 } });

function slotFor<T extends { category: string }>(slots: T[], cat: string) {
  return slots.find((s) => s.category === cat);
}

// ---------------------------------------------------------------------------
// routeFromSpecs
//
// Pinned-value tests for the per-spec projection formula, ahead of a planned
// consolidation with the identical formula duplicated in
// individual-accounts/contributions.ts. These pin
// TODAY's output for each of the formula's 4 branches so the refactor can be
// verified to produce byte-identical results.
// ---------------------------------------------------------------------------

/** Limits far above any fixture amount — the formula tests don't cap. */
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

/** Cap (capSpecs) then route one year: salary 130,000 on a 120,000 base,
 *  limits grown 3%. */
function route(
  specs: ContributionSpec[],
  limits: Record<string, number> = ROOMY_LIMITS,
  filingStatus = "Single",
) {
  const employerMatch = makeEmployerMatch();
  const capped = capSpecs(
    specs,
    {
      projectedSalary: 130000,
      salaryBase: 120000,
      limitGrowthFactor: () => 1.03,
    },
    {
      ctx: { taxYear: 2030, filingStatus, limits },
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

/** A routing-only spec: no account parts here, so it pays the synthetic pot. */
const unaccounted = (contributionAccountId: number) => ({
  contributionAccountId,
  account: ON_THE_POT,
});

describe("routeFromSpecs", () => {
  it("percent_of_salary: projectedSalary × salaryFraction × value", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "ira",
      method: "percent_of_salary",
      value: 0.1,
      salaryFraction: 0.5,
      taxTreatment: "pre_tax",
    });
    const slots = route([spec]);
    const ira = slotFor(slots, "ira")!;
    // 130000 * 0.5 * 0.1 = 6500
    expect(ira.employeeContrib).toBe(6500);
    expect(ira.rothContrib).toBe(0);
    expect(ira.traditionalContrib).toBe(6500);
  });

  it("contributionScaling fixed_amount: baseAnnual × limitGrowthFactor, salary-independent", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "hsa",
      method: "fixed_monthly",
      contributionScaling: "fixed_amount",
      baseAnnual: 4000,
      taxTreatment: "hsa",
    });
    const slots = route([spec]);
    const hsa = slotFor(slots, "hsa")!;
    // 4000 * 1.03 = 4120, unaffected by projectedSalary/baseSalary
    expect(hsa.employeeContrib).toBe(4120);
  });

  it("contributionScaling fixed_dollars: baseAnnual, with no limit growth", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "hsa",
      method: "fixed_monthly",
      contributionScaling: "fixed_dollars",
      baseAnnual: 4000,
      taxTreatment: "hsa",
    });
    const slots = route([spec]);
    // Limits grown 3% and pay 130,000 on 120,000: the row stays 4,000.
    expect(slotFor(slots, "hsa")!.employeeContrib).toBe(4000);
  });

  it("contributionScaling fixed_dollars: baseAnnual on a category whose fixed rows follow pay", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "brokerage",
      method: "fixed_monthly",
      contributionScaling: "fixed_dollars",
      baseAnnual: 10000,
      taxTreatment: "after_tax",
    });
    const slots = route([spec]);
    expect(slotFor(slots, "brokerage")!.employeeContrib).toBe(10000);
  });

  it("fixedContribScalesWithSalary category: baseAnnual × (projectedSalary / baseSalary)", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "brokerage",
      method: "fixed_monthly",
      baseAnnual: 10000,
      taxTreatment: "after_tax",
    });
    const slots = route([spec]);
    const brok = slotFor(slots, "brokerage")!;
    // 10000 * (130000 / 120000) = 10833.33
    expect(brok.employeeContrib).toBe(10833.33);
  });

  it("plain fixed (no scaling flag, no fixed_amount): baseAnnual × limitGrowthFactor", () => {
    const spec = makeContributionSpec({
      ...unaccounted(1),
      category: "403b",
      method: "fixed_monthly",
      baseAnnual: 5000,
      taxTreatment: "pre_tax",
    });
    const slots = route([spec]);
    const s403b = slotFor(slots, "403b")!;
    // 5000 * 1.03 = 5150, unaffected by projectedSalary/baseSalary
    expect(s403b.employeeContrib).toBe(5150);
  });
});

// What each routeFromSpecs case above grows with.
describe("contributionGrowth", () => {
  const row = (
    category: ContributionSpec["category"],
    contributionScaling?: ContributionSpec["contributionScaling"],
  ) => ({ method: "fixed_monthly", category, contributionScaling });

  it("a percent-of-pay row follows pay", () => {
    const spec = { method: "percent_of_salary", category: "ira" } as const;
    expect(contributionGrowth(spec)).toBe("pay");
  });

  it("a dollar row follows its account's scaling", () => {
    expect(contributionGrowth(row("hsa", "fixed_amount"))).toBe("irs_limits");
    expect(contributionGrowth(row("hsa", "fixed_dollars"))).toBe("none");
    expect(contributionGrowth(row("brokerage", "fixed_dollars"))).toBe("none");
    expect(contributionGrowth(row("brokerage", "fixed_amount"))).toBe(
      "irs_limits",
    );
  });

  it("only fixed dollars come ahead of the rows that share a slot by weight", () => {
    expect(setsItsDollars({ contributionScaling: "fixed_dollars" })).toBe(true);
    // As "scales_with_salary" did, which a limited account no longer stores.
    expect(setsItsDollars({ contributionScaling: "fixed_amount" })).toBe(false);
    expect(setsItsDollars({})).toBe(false);
  });

  it("scales_with_salary, or none stored: the account type decides", () => {
    expect(contributionGrowth(row("brokerage"))).toBe("pay");
    expect(contributionGrowth(row("403b"))).toBe("irs_limits");
    expect(contributionGrowth(row("403b", "scales_with_salary"))).toBe(
      "irs_limits",
    );
  });
});

describe("routeFromSpecs — IRS caps per person", () => {
  const limits = { ...ROOMY_LIMITS, "401k_employee_limit": 20000 };

  it("caps each person at their own limit, and sends none of the rest to brokerage", () => {
    const slots = route(
      [
        makeContributionSpec({
          ...unaccounted(1),
          category: "401k",
          method: "fixed_monthly",
          baseAnnual: 25000 / 1.03,
          taxTreatment: "tax_free",
          personId: 1,
          ownerName: "Avery",
        }),
        makeContributionSpec({
          ...unaccounted(2),
          category: "401k",
          method: "fixed_monthly",
          baseAnnual: 10000 / 1.03,
          taxTreatment: "pre_tax",
          personId: 2,
          ownerName: "Blake",
        }),
      ],
      limits,
    );
    const k = slotFor(slots, "401k")!;
    expect(k.employeeContrib).toBe(30000); // 20,000 + 10,000
    // The Roth share comes from the capped amounts: Avery's 20,000 Roth.
    expect(k.rothContrib).toBe(20000);
    expect(k.traditionalContrib).toBe(10000);
    expect(k.irsLimit).toBe(40000); // each person's limit, once
    expect(slotFor(slots, "brokerage")).toBeUndefined();
  });
});

describe("slotLimits", () => {
  it("splits a shared group's limit by employee money, room left to the leader", () => {
    const groups = new Map([["401k", 40000]]);
    expect(slotLimits(groups, { "401k": 10000, "403b": 5000 })).toMatchObject({
      "401k": 35000,
      "403b": 5000,
    });
    expect(slotLimits(groups, { "401k": 30000, "403b": 30000 })).toMatchObject({
      "401k": 20000,
      "403b": 20000,
    });
    expect(slotLimits(groups, {})).toMatchObject({ "401k": 40000, "403b": 0 });
  });
});

describe("routeFromSpecs — HSA with no coverage type", () => {
  it("is capped at the self-only limit (the lower bound)", () => {
    const limits = {
      ...ROOMY_LIMITS,
      hsa_individual_limit: 4000,
      hsa_family_limit: 8000,
    };
    const slots = route(
      [
        makeContributionSpec({
          ...unaccounted(1),
          category: "hsa",
          method: "fixed_monthly",
          baseAnnual: 6000 / 1.03,
          taxTreatment: "hsa",
          personId: 1,
          hsaCoverageType: null,
        }),
      ],
      limits,
    );
    const hsa = slotFor(slots, "hsa")!;
    expect(hsa.employeeContrib).toBe(4000);
    expect(hsa.irsLimit).toBe(4000);
    expect(slotFor(slots, "brokerage")).toBeUndefined();
  });
});

describe("decumulationPortfolioContributions — a fixed row after retirement", () => {
  /** Year 5 of a plan with limits growing 2%: a 6,000 Portfolio row that
   *  continues after retirement, with the given scaling. */
  function reported(scaling: ContributionSpec["contributionScaling"]) {
    const indKey = makeIndKey();
    const brokerage = makeIndividualAccount({
      name: "Portfolio brokerage",
      category: "brokerage",
      taxType: "afterTax",
      parentCategory: "Portfolio",
      startingBalance: 1000,
    });
    const spec = makeContributionSpec({
      contributionAccountId: 1,
      account: paysInto(brokerage),
      category: "brokerage",
      method: "fixed_monthly",
      baseAnnual: 6000,
      taxTreatment: "after_tax",
      parentCategory: "Portfolio",
      retirementBehavior: "continues_after_retirement",
      contributionScaling: scaling,
    });
    const context = {
      input: {
        brokerageContributionRamp: 0,
        limitGrowthRate: 0.02,
        irsLimitCaps: IRA_CAPS,
        asOfDate: new Date(2026, 3, 1),
      },
      indKey,
      indAccounts: [brokerage],
    };
    const state = {
      contributionSpecs: [spec],
      specToAccount: new Map([[specKeyOf(spec), [indKey(brokerage)]]]),
      lastPaidYears: new Map(),
      indBalance: new Map([[indKey(brokerage), 1000]]),
    };
    type Step = typeof decumulationPortfolioContributions;
    const { byKind } = decumulationPortfolioContributions(
      // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
      context as unknown as Parameters<Step>[0],
      // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
      state as unknown as Parameters<Step>[1],
      { yearIndex: 5, setup: retiredYearSetup(2031, 1) },
    );
    return byKind.specs.get(indKey(brokerage));
  }

  it("fixed_dollars reports its base dollars", () => {
    expect(reported("fixed_dollars")).toBe(6000);
  });

  it("fixed_amount grows with limits: 6,000 × 1.02^5", () => {
    expect(reported("fixed_amount")).toBe(6624.48);
  });

  // A Portfolio IRA row configured at 10,000 a year stops at its 7,000 limit
  // (no limit growth), and nothing goes to the Portfolio brokerage.
  it("engine/C4-decum [ENG-12] a row over its limit reports 7,000 to the IRA and nothing to the brokerage", () => {
    const indKey = makeIndKey();
    const part = (
      category: "ira" | "brokerage",
      taxType: "taxFree" | "afterTax",
    ) =>
      makeIndividualAccount({
        name: `Portfolio ${category}`,
        category,
        taxType,
        parentCategory: "Portfolio",
        startingBalance: 1000,
      });
    const ira = part("ira", "taxFree");
    const brokerage = part("brokerage", "afterTax");
    const spec = makeContributionSpec({
      contributionAccountId: 1,
      account: paysInto(ira),
      category: "ira",
      method: "fixed_annual",
      value: 7000,
      baseAnnual: 7000,
      configured: { value: 10_000, baseAnnual: 10_000 },
      taxTreatment: "tax_free",
      parentCategory: "Portfolio",
      retirementBehavior: "continues_after_retirement",
      contributionScaling: "fixed_dollars",
    });
    const accounts = [ira, brokerage];
    const context = {
      input: {
        brokerageContributionRamp: 0,
        limitGrowthRate: 0,
        irsLimitCaps: IRA_CAPS,
        asOfDate: new Date(2026, 3, 1),
      },
      firstYearFraction: 0.75,
      indKey,
      indAccounts: accounts,
      indParentCat: new Map(accounts.map((a) => [indKey(a), "Portfolio"])),
    };
    const state = {
      contributionSpecs: [spec],
      specToAccount: new Map([[specKeyOf(spec), [indKey(ira)]]]),
      lastPaidYears: new Map(),
      indBalance: new Map(accounts.map((a) => [indKey(a), 1000])),
    };
    type Step = typeof decumulationPortfolioContributions;
    const sumOf = (byPart: Map<string, number>) =>
      [...byPart.values()].reduce((sum, amount) => sum + amount, 0);
    const reportedAt = (yearIndex: number, spendingShare: number) => {
      const out = decumulationPortfolioContributions(
        // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
        context as unknown as Parameters<Step>[0],
        // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
        state as unknown as Parameters<Step>[1],
        {
          yearIndex,
          setup: retiredYearSetup(2026 + yearIndex, spendingShare),
        },
      );
      return {
        total: sumOf(out.byKind.specs) + sumOf(out.byKind.ramp),
        ira: out.byKind.specs.get(indKey(ira)) ?? 0,
        balance: state.indBalance.get(indKey(brokerage)) ?? 0,
      };
    };
    cents(reportedAt(5, 1), { total: 7_000, ira: 7_000, balance: 1_000 });
    // A retired year 0 with 9 of its months in the plan: the 3 before it
    // held min(7,000, 10,000 × 3/12) = 2,500 of the year's limit, so the IRA
    // takes min(7,500, 7,000 − 2,500) = 4,500.
    cents(reportedAt(0, 0.75), { total: 4_500, ira: 4_500, balance: 1_000 });
    // The specs' own step reports the same, its ramp left out.
    type Specs = typeof decumulationSpecContributions;
    const byPart = decumulationSpecContributions(
      // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
      context as unknown as Parameters<Specs>[0],
      // eslint-disable-next-line no-restricted-syntax -- a fixture with just the fields the step reads
      state as unknown as Parameters<Specs>[1],
      {
        lgf: () => 1,
        months: { yearIndex: 5, setup: retiredYearSetup(2031, 1) },
      },
    );
    cents(
      { total: sumOf(byPart), ira: byPart.get(indKey(ira)) ?? 0 },
      { total: 7_000, ira: 7_000 },
    );
  });
});
