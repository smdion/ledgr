/**
 * Answer key, SP4: the one FI target in both "FI target spending" modes
 * (decisions Q-SP34-KEEP and Q-FI-SPENDING-SELECT; spec rows in
 * `.scratch/docs/plans/v0.11.3-scope-DRAFT.md` SP4 and design-SPEND-CLARITY).
 * Ids are prefixed `household/`; the bracketed part is the
 * docs/CALCULATIONS.md row (HH-26; HH-47 for Relocation).
 *
 * Every figure is worked by hand from the two rules, never read from `src/`:
 * - Today's Budget mode: active Budget's yearly expenses ÷ FI rate, no Social
 *   Security subtracted. This is today's formula, so these cases pass now: no
 *   FI figure moves at upgrade (the default mode).
 * - Retirement budget mode: (Retirement budget − Social Security) ÷ FI rate.
 *   These are the red cases; the SP4 build lane flips them.
 * Progress = (portfolio + cash) ÷ FI target (HH-26).
 *
 * The input names below (`fiSpending`, `retirementBudget`,
 * `socialSecurityAnnual`) are this key's guess at SP4's shape. They are only
 * used inside `fiTargetInput` and `relocationInput`, so the build lane
 * renames them there. Today's code ignores them, which is why the red cases
 * pin today's figure beside the decided one.
 *
 * Open (owner questions in the hand-back, so no case here): Social Security
 * larger than the Retirement budget, Social Security's start age and dollars,
 * the Relocation arm's spending in Retirement budget mode, and what history
 * says about the mode a stored year used (B3).
 *
 * Inputs: invented households.
 */
import { describe, it } from "vitest";
import { cents, xfail } from "../../fixtures/answer-key";
import { calculateNetWorth } from "@/lib/pure/net-worth/net-worth";
import { calculateRelocation } from "@/lib/pure/retirement/relocation";
import type { NetWorthInput } from "@/lib/pure/net-worth/net-worth.types";
import { AS_OF_DATE } from "../fixtures";

const TODO =
  'v0.11.3 SP4 "One `fiTarget`; FI target spending selector" (Q-FI-SPENDING-SELECT)';

type FiSpending = "todays_budget" | "retirement_budget";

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

/** Nothing owned or owed beyond the liquid money in `liquid`. */
function fiTargetInput(
  mode: FiSpending,
  s: Spending,
  liquid: { portfolioTotal?: number; cash?: number } = {},
) {
  const input = {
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
    fiSpending: mode,
    retirementBudget: s.retirementBudget,
    socialSecurityAnnual: s.socialSecurity,
  };
  return input satisfies Record<string, unknown> as NetWorthInput;
}

const fiOf = (
  mode: FiSpending,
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

describe("household: the FI target by FI-spending mode", () => {
  xfail({
    id: "household/T1 [HH-26]",
    todo: TODO,
    // Retirement budget mode: (90,000 − 40,000) / 0.04 = 1,250,000.
    // Today: Budget / rate = 120,000 / 0.04 = 3,000,000, whatever the mode.
    run: () => fiOf("retirement_budget", T1).fiTarget,
    expected: 1_250_000,
    today: 3_000_000,
  });

  it("household/SP4-T1-BUDGET [HH-26] T1's household in Today's Budget mode: 3,000,000", () => {
    // 120,000 / 0.04 = 3,000,000. No Social Security subtracted, and the
    // Retirement budget is not read: the upgrade moves nothing.
    cents(fiOf("todays_budget", T1).fiTarget, 3_000_000);
  });

  xfail({
    id: "household/SP4-HH-TARGET [HH-26]",
    todo: TODO,
    // Retirement budget mode, two people: Social Security adds up to 28,000 +
    // 18,000 = 46,000; (96,000 − 46,000) / 0.035 = 50,000 / 0.035 =
    // 1,428,571.4286.
    // Today: 84,000 / 0.035 = 2,400,000.
    run: () => fiOf("retirement_budget", HOUSEHOLD).fiTarget,
    expected: 1_428_571.43,
    today: 2_400_000,
  });

  xfail({
    id: "household/SP4-HH-PROGRESS [HH-26]",
    todo: TODO,
    // Progress against that target: 320,000 / 1,428,571.4286 = 0.224 (320,000
    // × 0.035 / 50,000 = 11,200 / 50,000).
    // Today: 320,000 / 2,400,000 = 0.133333.
    run: () =>
      fiOf("retirement_budget", HOUSEHOLD, HOUSEHOLD_LIQUID).fiProgress,
    expected: 0.224,
    today: 0.133333,
    tolerance: 0.00005,
  });

  it("household/SP4-HH-BUDGET [HH-26] the household in Today's Budget mode: 2,400,000 and 13.33%", () => {
    // 84,000 / 0.035 = 2,400,000; 320,000 / 2,400,000 = 0.133333. The Retirement
    // budget (96,000) and Social Security (46,000) are not read.
    const r = fiOf("todays_budget", HOUSEHOLD, HOUSEHOLD_LIQUID);
    cents(r.fiTarget, 2_400_000);
    cents(r.fiProgress, 0.133333, 0.00005);
  });
});

describe("household: Relocation's current-arm FI target by FI-spending mode", () => {
  /** Current spending 10,000 a month (120,000 a year) = T1's Budget. */
  const relocationInput = (mode: FiSpending, s: Spending) => ({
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
    socialSecurityAnnual: s.socialSecurity,
    asOfDate: AS_OF_DATE,
    fiSpending: mode,
    retirementBudget: s.retirementBudget,
  });

  xfail({
    id: "household/SP4-RELOC [HH-47]",
    todo: TODO,
    // One fiTarget: the Relocation card's "current" target equals Net Worth's
    // T1 figure in Retirement budget mode, (90,000 − 40,000) / 0.04 =
    // 1,250,000. Today: 120,000 / 0.04 = 3,000,000.
    run: () =>
      calculateRelocation(relocationInput("retirement_budget", T1))
        .currentFiTarget,
    expected: 1_250_000,
    today: 3_000_000,
  });

  it("household/SP4-RELOC-BUDGET [HH-47] Today's Budget mode: 3,000,000, the same as Net Worth", () => {
    // 120,000 / 0.04 = 3,000,000 on both screens.
    cents(
      calculateRelocation(relocationInput("todays_budget", T1)).currentFiTarget,
      3_000_000,
    );
  });
});
