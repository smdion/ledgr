/**
 * Answer key, SP4: the one FI target in both "FI target spending" modes
 * (decisions Q-SP34-KEEP and Q-FI-SPENDING-SELECT; spec rows in
 * `.scratch/docs/plans/v0.11.3-scope-DRAFT.md` SP4 and design-SPEND-CLARITY).
 * Ids are prefixed `household/`; the bracketed part is the
 * docs/CALCULATIONS.md row (HH-26; HH-47 for Relocation).
 *
 * Every figure is worked by hand from the two rules, never read from `src/`:
 * - Today's Budget mode (the default): active Budget's yearly expenses ÷ FI
 *   rate, no Social Security subtracted. This is the formula before SP4, so
 *   no FI figure moves at upgrade.
 * - Retirement budget mode: (Retirement budget − Social Security) ÷ FI rate,
 *   and no target when Social Security covers the Retirement budget.
 * Progress = (portfolio + cash) ÷ FI target (HH-26).
 *
 * Inputs: invented households.
 */
import { describe, it, expect } from "vitest";
import { cents, present } from "../../fixtures/answer-key";
import { calculateNetWorth } from "@/lib/pure/net-worth/net-worth";
import { computeFiTarget } from "@/lib/pure/net-worth/fi-target";
import type { FiSpending } from "@/lib/pure/net-worth/fi-target";
import { calculateRelocation } from "@/lib/pure/retirement/relocation";
import type { NetWorthInput } from "@/lib/pure/net-worth/net-worth.types";
import { AS_OF_DATE } from "../fixtures";

type FiSpendingMode = FiSpending["mode"];

/** The household's four spending inputs, whichever mode reads them. */
interface Spending {
  /** The active Budget's yearly expenses. */
  budget: number;
  /** The Retirement budget the Retirement page spends. */
  retirementBudget: number;
  /** Social Security, yearly, summed over the household. */
  socialSecurity: number;
  rate: number;
}

const fiSpendingOf = (mode: FiSpendingMode, s: Spending): FiSpending =>
  mode === "todays_budget"
    ? { mode }
    : {
        mode,
        retirementBudget: s.retirementBudget,
        socialSecurity: s.socialSecurity,
      };

/** Nothing owned or owed beyond the liquid money in `liquid`. */
function fiTargetInput(
  mode: FiSpendingMode,
  s: Spending,
  liquid: { portfolioTotal?: number; cash?: number } = {},
): NetWorthInput {
  return {
    portfolioTotal: liquid.portfolioTotal ?? 0,
    cash: liquid.cash ?? 0,
    homeValueEstimated: 0,
    homeValueConservative: 0,
    otherAssets: 0,
    mortgageBalance: 0,
    otherLiabilities: 0,
    averageAge: 40,
    effectiveIncome: 100_000,
    lifetimeEarnings: 1_000_000,
    annualExpenses: s.budget,
    fiRate: s.rate,
    asOfDate: new Date("2026-06-01T12:00:00Z"),
    fiSpending: fiSpendingOf(mode, s),
  };
}

const fiOf = (
  mode: FiSpendingMode,
  s: Spending,
  liquid?: { portfolioTotal?: number; cash?: number },
) => calculateNetWorth(fiTargetInput(mode, s, liquid));

/** T1's household: Budget 120,000; Retirement budget 90,000; SS 40,000; 4%. */
const T1: Spending = {
  budget: 120_000,
  retirementBudget: 90_000,
  socialSecurity: 40_000,
  rate: 0.04,
};

/**
 * A two-person household: Budget 84,000; Retirement budget 96,000; one
 * person's Social Security 28,000 and the other's 18,000 (46,000 together);
 * FI rate 3.5%; accounts 300,000 and cash 20,000 (liquid 320,000).
 */
const HOUSEHOLD: Spending = {
  budget: 84_000,
  retirementBudget: 96_000,
  socialSecurity: 28_000 + 18_000,
  rate: 0.035,
};
const HOUSEHOLD_LIQUID = { portfolioTotal: 300_000, cash: 20_000 };

const near = (actual: number | null, expected: number, tolerance?: number) =>
  cents(present(actual), expected, tolerance);

describe("household: the FI target by FI-spending mode", () => {
  it("household/T1 [HH-26] T1's household in Retirement budget mode: 1,250,000", () => {
    // (90,000 − 40,000) / 0.04 = 1,250,000.
    near(fiOf("retirement_budget", T1).fiTarget, 1_250_000);
  });

  it("household/SP4-T1-BUDGET [HH-26] T1's household in Today's Budget mode: 3,000,000", () => {
    // 120,000 / 0.04 = 3,000,000. No Social Security subtracted, and the
    // Retirement budget is not read: the upgrade moves nothing.
    near(fiOf("todays_budget", T1).fiTarget, 3_000_000);
  });

  it("household/SP4-HH-TARGET [HH-26] the household in Retirement budget mode: 1,428,571.43", () => {
    // Social Security adds up to 28,000 + 18,000 = 46,000;
    // (96,000 − 46,000) / 0.035 = 50,000 / 0.035 = 1,428,571.4286.
    near(fiOf("retirement_budget", HOUSEHOLD).fiTarget, 1_428_571.43);
  });

  it("household/SP4-HH-PROGRESS [HH-26] progress in Retirement budget mode: 22.4%", () => {
    // 320,000 / 1,428,571.4286 = 0.224 (320,000 × 0.035 / 50,000 =
    // 11,200 / 50,000).
    near(
      fiOf("retirement_budget", HOUSEHOLD, HOUSEHOLD_LIQUID).fiProgress,
      0.224,
      0.00005,
    );
  });

  it("household/SP4-HH-BUDGET [HH-26] the household in Today's Budget mode: 2,400,000 and 13.33%", () => {
    // 84,000 / 0.035 = 2,400,000; 320,000 / 2,400,000 = 0.133333. The Retirement
    // budget (96,000) and Social Security (46,000) are not read.
    const r = fiOf("todays_budget", HOUSEHOLD, HOUSEHOLD_LIQUID);
    near(r.fiTarget, 2_400_000);
    near(r.fiProgress, 0.133333, 0.00005);
  });

  it("household/SP4-SS-COVERS [HH-26] Social Security above the Retirement budget: no target", () => {
    // Retirement budget 30,000 and Social Security 40,000: Social Security
    // covers the budget, so there is no target (not $0 to save).
    const spending: FiSpending = {
      mode: "retirement_budget",
      retirementBudget: 30_000,
      socialSecurity: 40_000,
    };
    expect(computeFiTarget(120_000, spending, 0.04)).toBeNull();
    const r = calculateNetWorth({
      ...fiTargetInput("todays_budget", T1, { portfolioTotal: 50_000 }),
      fiSpending: spending,
    });
    expect(r.fiTarget).toBeNull();
    expect(r.fiProgress).toBeNull();
  });

  it("household/SP4-SS-EQUAL [HH-26] Social Security equal to the Retirement budget: no target", () => {
    // 40,000 − 40,000 = 0 left to fund: Social Security covers it all.
    const spending: FiSpending = {
      mode: "retirement_budget",
      retirementBudget: 40_000,
      socialSecurity: 40_000,
    };
    expect(computeFiTarget(120_000, spending, 0.04)).toBeNull();
  });
});

describe("household: Relocation's FI targets by FI-spending mode", () => {
  /** Current spending 10,000 a month (120,000 a year) = T1's Budget. */
  const relocationInput = (mode: FiSpendingMode, s: Spending) => ({
    currentMonthlyExpenses: s.budget / 12,
    relocationMonthlyExpenses: 12_000,
    yearAdjustments: [],
    contributionOverrides: [],
    largePurchases: [],
    currentAge: 30,
    retirementAge: 60,
    currentPortfolio: 200_000,
    currentAnnualContributions: 30_000,
    currentEmployerContributions: 10_000,
    currentCombinedSalary: 200_000,
    relocationAnnualContributions: 25_000,
    relocationEmployerContributions: 8_000,
    relocationCombinedSalary: 220_000,
    currentSalaryGrowthRate: 0.03,
    relocationSalaryGrowthRate: 0.04,
    withdrawalRate: s.rate,
    inflationRate: 0.03,
    nominalReturnRate: 0.07,
    asOfDate: AS_OF_DATE,
    fiSpending: fiSpendingOf(mode, s),
  });

  it("household/SP4-RELOC [HH-47] Retirement budget mode: 1,250,000, the same as Net Worth", () => {
    // One fiTarget: the Relocation card's "current" target equals Net Worth's
    // T1 figure, (90,000 − 40,000) / 0.04 = 1,250,000.
    near(
      calculateRelocation(relocationInput("retirement_budget", T1))
        .currentFiTarget,
      1_250_000,
    );
  });

  it("household/SP4-RELOC-COVERED [HH-47] Social Security covers the current arm: it counts as 0 in the added nest egg", () => {
    // Retirement budget 30,000, Social Security 40,000: the current arm has no
    // target. The relocation arm spends its own column, 12,000 a month
    // (144,000): (144,000 − 40,000) / 0.04 = 2,600,000, all of it added.
    const covered = { ...T1, retirementBudget: 30_000 };
    const r = calculateRelocation(
      relocationInput("retirement_budget", covered),
    );
    expect(r.currentFiTarget).toBeNull();
    near(r.relocationFiTarget, 2_600_000);
    near(r.additionalNestEggNeeded, 2_600_000);
  });

  it("household/SP5-RELOC-ARM-COVERED [HH-47] Social Security covers the relocation arm: no target, and it counts as 0", () => {
    // The relocation arm spends 3,000 a month (36,000), below Social Security's
    // 40,000: no target (not $0). The current arm is (90,000 − 40,000) / 0.04 =
    // 1,250,000. Added: 0 − 1,250,000 = −1,250,000.
    const r = calculateRelocation({
      ...relocationInput("retirement_budget", T1),
      relocationMonthlyExpenses: 3_000,
    });
    near(r.currentFiTarget, 1_250_000);
    expect(r.relocationFiTarget).toBeNull();
    near(r.additionalNestEggNeeded, -1_250_000);
  });

  it("household/SP4-RELOC-ARM [HH-47] Retirement budget mode: the relocation arm's budget is its own column's total", () => {
    // The relocation arm's column is 12,000 a month (144,000):
    // (144,000 − 40,000) / 0.04 = 2,600,000. The current arm reads the
    // Retirement budget: 1,250,000. Added: 2,600,000 − 1,250,000 = 1,350,000.
    const r = calculateRelocation(relocationInput("retirement_budget", T1));
    near(r.relocationFiTarget, 2_600_000);
    near(r.additionalNestEggNeeded, 1_350_000);
  });

  it("household/SP5-RELOC-SAME [HH-47] Retirement budget mode, the relocation arm spending today's 120,000: the arms still differ", () => {
    // The relocation arm: (120,000 − 40,000) / 0.04 = 2,000,000. The current
    // arm reads the Retirement budget (90,000), not today's spending:
    // 1,250,000. Added: 750,000 = (120,000 − 90,000) / 0.04.
    const r = calculateRelocation({
      ...relocationInput("retirement_budget", T1),
      relocationMonthlyExpenses: 10_000,
    });
    near(r.currentFiTarget, 1_250_000);
    near(r.relocationFiTarget, 2_000_000);
    near(r.additionalNestEggNeeded, 750_000);
  });

  it("household/SP4-RELOC-BUDGET [HH-47] Today's Budget mode: 3,000,000, the same as Net Worth", () => {
    // 120,000 / 0.04 = 3,000,000 on both screens.
    near(
      calculateRelocation(relocationInput("todays_budget", T1)).currentFiTarget,
      3_000_000,
    );
  });
});
