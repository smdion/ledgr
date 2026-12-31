import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { runStressTestScenarios } from "@/lib/pure/simulation/stress-test-run";
import { calculateProjection } from "@/lib/pure/engine";
import { planWithdrawalsStartAge } from "@/lib/pure/household/household-timeline";
import { fixedNestEggAtRetirement } from "@/lib/pure/retirement/nest-egg-reading";
import { inputDeflator } from "@/lib/pure/simulation/run-prices";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { yearOneRate } from "@/lib/pure/retirement/year-one-rate";
import { roundToCents } from "@/lib/utils/math";
import { capsFromBaseLimits, withCapsAge } from "../../helpers/irs-limit-caps";
import { shippedTaxTables } from "../../helpers/tax-data";
import { makeAccumulationDefaults } from "../fixtures/engine-fixtures";
import { onePerson } from "../../fixtures/engine-people";
import { engineInput, primaryBenefit } from "../fixtures/engine-input";

describe("runStressTestScenarios (M2)", () => {
  const AS_OF = new Date("2026-01-01");

  it("a withdrawal rate in the defaults changes no row of a budget-seeded plan", () => {
    // A budget-seeded plan's spending never reads the rate, so no row can differ by it.
    const run = (withdrawalRate: number) =>
      runStressTestScenarios(
        planInput(
          makeBaseInput(),
          makeDecumulationDefaults({ withdrawalRate }),
        ),
      );
    expect(run(0.03)).toEqual(run(0.06));
  });

  it("runs on the plan's own inflation and pay: only growth moves", () => {
    const results = (inflationRate: number) =>
      runStressTestScenarios(planInput({ ...makeBaseInput(), inflationRate }));
    // A higher plan inflation changes every row's nest egg (it is the plan's, not a scenario's).
    expect(results(0.05).scenarios[0]!.nestEggToday).not.toBe(
      results(0.02).scenarios[0]!.nestEggToday,
    );
  });

  function makeBaseInput() {
    return engineInput(
      withCapsAge({
        budgetContributionLines: 0,
        accumulationDefaults: makeAccumulationDefaults({
          contributionRate: 0.15,
          accountSplits: {
            "401k": 0.5,
            "403b": 0,
            hsa: 0.1,
            ira: 0.1,
            brokerage: 0.3,
          },
        }),
        currentAge: 35,
        people: onePerson(AS_OF.getFullYear() - 35),
        withdrawalsStartYear: AS_OF.getFullYear() + 30,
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
          ira: {
            structure: "roth_traditional",
            traditional: 30000,
            roth: 20000,
          },
          brokerage: {
            structure: "basis_tracking",
            balance: 30000,
            basis: 20000,
          },
        },
        // No budget until retirement: nothing is drawn before it.
        annualExpenses: 0,
        decumulationAnnualExpenses: 72000,
        inflationRate: 0.025,
        returnRates: [{ label: "7%", rate: 0.07 }],
        socialSecurityAnnual: 36000,
        ssStartAge: 67,
        asOfDate: AS_OF,
      }),
    );
  }

  const distributionTaxRates = {
    ...shippedTaxTables(),
    traditionalFallbackRate: 0.22,
    roth: 0,
    brokerage: 0.15,
  };

  /** A fully-resolved `decumulationDefaults`, as the router's `buildDecumulationDefaults`
   *  builds it; every row runs it as it is. */
  function makeDecumulationDefaults(
    overrides: Partial<ProjectionInput["decumulationDefaults"]> = {},
  ): ProjectionInput["decumulationDefaults"] {
    return {
      withdrawalRate: 0.04,
      withdrawalRoutingMode: "bracket_filling",
      withdrawalOrder: [],
      // bracket_filling doesn't read splits.
      withdrawalSplits: { "401k": 0, "403b": 0, ira: 0, hsa: 0, brokerage: 0 },
      withdrawalTaxPreference: {},
      distributionTaxRates,
      withdrawalStrategy: "fixed",
      strategyParams: { fixed: {} },
      ...overrides,
    };
  }

  /** The plan's engine input, as the router resolves it: no Changes by year. */
  function planInput(
    base: ReturnType<typeof makeBaseInput>,
    decumulationDefaults = makeDecumulationDefaults(),
  ): ProjectionInput {
    return {
      ...base,
      decumulationDefaults,
      accumulationOverrides: [],
      decumulationOverrides: [],
    } as ProjectionInput;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the Weak and Strong markets rows, growth moved by 2 points", () => {
    const { scenarios } = runStressTestScenarios(planInput(makeBaseInput()));
    expect(scenarios.map((r) => [r.key, r.label, r.growthShift])).toEqual([
      ["weak", "Weak markets", -0.02],
      ["strong", "Strong markets", 0.02],
    ]);
  });

  it("the plan row is the plan's own run: its nest egg at the plan's retirement age, in today's dollars", () => {
    const base = makeBaseInput();
    const { plan } = runStressTestScenarios(planInput(base));
    const own = calculateProjection(planInput(base));
    const nestEgg = fixedNestEggAtRetirement(
      own.projectionByYear,
      planWithdrawalsStartAge(base),
      inputDeflator(base),
    );
    expect(plan.nestEggToday).toBe(roundToCents(nestEgg!.today));
    expect(plan.firstYearRate).toBe(yearOneRate(own));
    expect(plan.failureAge).toBe(assessPlan(own).failureAge);
  });

  it("a later retirement year moves the plan row and both stress rows together", () => {
    // In a couple, withdrawals start when the last earner retires: the plan's retirement year.
    const base = makeBaseInput();
    const later = {
      ...base,
      withdrawalsStartYear: base.withdrawalsStartYear + 5,
    };
    for (const input of [base, later]) {
      const { plan, scenarios } = runStressTestScenarios(planInput(input));
      const [weak, strong] = scenarios;
      expect(weak!.nestEggToday).toBeLessThan(plan.nestEggToday!);
      expect(strong!.nestEggToday).toBeGreaterThan(plan.nestEggToday!);
    }
  });

  it("the Strong markets row has the larger nest egg, and the same year-1 budget", () => {
    const [weak, strong] = runStressTestScenarios(
      planInput(makeBaseInput()),
    ).scenarios;
    expect(strong!.nestEggToday).toBeGreaterThan(weak!.nestEggToday!);
    // The budget-seeded year 1 is the plan's budget in every row: growth does not move it.
    expect(strong!.sustainableWithdrawal).toBe(weak!.sustainableWithdrawal);
  });

  it("each row's first-year rate is its year-1 draw over the balance carried in", () => {
    const [weak, strong] = runStressTestScenarios(
      planInput(makeBaseInput()),
    ).scenarios;
    // Same draw over a larger balance is a smaller rate.
    expect(weak!.firstYearRate).toBeGreaterThan(0);
    expect(strong!.firstYearRate).toBeLessThan(weak!.firstYearRate!);
  });

  it("every result has a non-negative nest egg and sustainable withdrawal", () => {
    const { plan, scenarios } = runStressTestScenarios(
      planInput(makeBaseInput()),
    );
    for (const r of [plan, ...scenarios]) {
      expect(r.nestEggToday).toBeGreaterThanOrEqual(0);
      expect(r.sustainableWithdrawal).toBeGreaterThanOrEqual(0);
    }
  });

  it("handles already-retired users (currentAge >= retirementAge)", () => {
    // When the user is already in decumulation, the helper falls back to
    // projectionByYear[0] for the nest-egg reading instead of searching
    // for the retirement age row. Exercise that branch so it's covered.
    const base = makeBaseInput();
    const people = onePerson(AS_OF.getFullYear() - 68);
    const { plan, scenarios } = runStressTestScenarios(
      planInput({
        ...base,
        currentAge: 68,
        people,
        socialSecurityEntries: primaryBenefit({ people }, 36000, 67),
        withdrawalsStartYear: AS_OF.getFullYear() - 3,
      }),
    );
    expect(scenarios).toHaveLength(2);
    for (const r of [plan, ...scenarios]) {
      expect(r.nestEggToday).toBeGreaterThanOrEqual(0);
    }
  });

  it("respects non-fixed active strategies (e.g. guyton_klinger)", () => {
    // withdrawalStrategy + strategyParams on decumulationDefaults are what
    // the engine actually reads. Swap to guyton_klinger so the
    // strategy-params path is exercised rather than the trivial fixed
    // default.
    const results = runStressTestScenarios(
      planInput(
        makeBaseInput(),
        makeDecumulationDefaults({
          withdrawalStrategy: "guyton_klinger",
          strategyParams: {
            guyton_klinger: {
              upperGuardrail: 0.8,
              lowerGuardrail: 1.2,
              increasePercent: 0.1,
              decreasePercent: 0.1,
              skipInflationAfterLoss: true,
            },
          },
        }),
      ),
    );
    expect(results.scenarios).toHaveLength(2);
  });
});
