/**
 * Guyton-Klinger guardrails on the withdrawal rate (spending less Social Security, over balance).
 * Raises and cuts are a share of the portfolio draw, a flat loan payment included, and land on the
 * rest of spending. A change in Social Security or in the loan payments (in today's dollars)
 * rescales the anchor instead. Cross-year state is owned by the orchestrator.
 */
import { roundToCents } from "../../../utils/math";
import type {
  SpendingStrategyInput,
  SpendingStrategyResult,
  GuytonKlingerStrategyParams,
} from "../types/spending-strategy";

/** GK06 p7: capital preservation stops this many years before the horizon. */
const CAPITAL_PRESERVATION_SUNSET_YEARS = 15;

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GuytonKlingerParams {
  /** If the draw's rate < initialRate × upperGuardrail, increase spending. */
  upperGuardrail: number;
  /** If the draw's rate > initialRate × lowerGuardrail, decrease spending. */
  lowerGuardrail: number;
  /** Spending increase when upper guardrail triggers. E.g. 0.10 = 10%. */
  increasePercent: number;
  /** Spending decrease when lower guardrail triggers. E.g. 0.10 = 10%. */
  decreasePercent: number;
  /** Skip inflation adjustment in years following a portfolio loss. */
  skipInflationAfterLoss: boolean;
}

export interface GuytonKlingerInput {
  params: GuytonKlingerParams;
  /** The growing part of spending (already inflation-adjusted by orchestrator): every raise and
   *  cut lands here. */
  projectedExpenses: number;
  /** The year's flat loan payments, drawn on top of it. */
  loanPayments: number;
  /** Total portfolio balance at start of year (pre-withdrawal). */
  portfolioBalance: number;
  /** Social Security paid this year — the part of spending the portfolio
   *  doesn't pay. */
  ssIncome: number;
  /** The same benefits in today's dollars, and this year's growth since
   *  the input's year. Omitted: `ssIncome` and 1 (no growth). */
  ssIncomeToday?: number;
  ssGrowthFactor?: number;
  /** Effective inflation rate applied this year. */
  effectiveInflation: number;
  /** Whether a budget override is active this year. */
  hasBudgetOverride: boolean;
  /** Year index > 0 (needed to check if inflation was applied). */
  yearIndex: number;
  /** Years from this year to the Projection's final year: capital preservation is off under 15. */
  yearsToProjectionEnd: number;
  // --- Cross-year state (orchestrator-owned) ---
  /** Initial withdrawal rate, set on first decumulation year. Null if not yet set. */
  initialWithdrawalRate: number | null;
  /** Prior year's return rate. Null for first year. */
  priorYearReturn: number | null;
  /** The Social Security the anchor reflects, in today's dollars; null in
   *  the first year. */
  priorSsIncome: number | null;
  /** The loan payments the anchor reflects, in today's dollars. */
  priorLoanPayments: number;
}

interface GuytonKlingerResult {
  /** Adjusted spending for this year. */
  projectedExpenses: number;
  /** Which guardrail triggered, if any. */
  guardrailTriggered: "increase" | "decrease" | "skip_inflation" | null;
  // --- Updated cross-year state ---
  /** Initial withdrawal rate (set on first call, unchanged after). */
  initialWithdrawalRate: number | null;
  /** Updated base spending. */
  baseSpending: number | null;
  /** The Social Security the anchor now reflects — next year's
   *  `priorSsIncome`. Held at last year's through a year the portfolio
   *  pays nothing, so the first year it pays again rescales from there. */
  ssIncomeJudged: number | null;
  /** The loan payments the anchor now reflects, in today's dollars, held likewise. */
  loanPaymentsJudged: number;
}

/** The anchor rescaled when Social Security less the loan payments changes in today's dollars (a
 *  benefit starts, a payment loses value to inflation, a loan is paid off): the portfolio's share
 *  of the same spending before and after, both at this year's prices. None of these is a market
 *  move, so none may trip a guardrail. Unchanged when either share is zero. */
function rescaleForIncome(
  anchor: number,
  spending: number,
  priorIncomeToday: number | null,
  incomeToday: number,
  income: number,
  growthFactor: number,
): number {
  if (
    priorIncomeToday === null ||
    Math.abs(incomeToday - priorIncomeToday) <= 0.01
  )
    return anchor;
  const before = Math.max(0, spending - priorIncomeToday * growthFactor);
  const after = Math.max(0, spending - income);
  return before > 0 && after > 0 ? anchor * (after / before) : anchor;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

/**
 * Applies the guardrails without mutating input. Exported for unit tests only: production goes
 * through `applyGuytonKlingerStrategy`, the dispatcher-conforming entry point.
 */
export function applyGuytonKlinger(
  input: GuytonKlingerInput,
): GuytonKlingerResult {
  const {
    params: gk,
    portfolioBalance,
    effectiveInflation,
    hasBudgetOverride,
    yearIndex,
  } = input;
  let { projectedExpenses, initialWithdrawalRate } = input;
  let guardrailTriggered: GuytonKlingerResult["guardrailTriggered"] = null;

  const growthFactor = input.ssGrowthFactor ?? 1;
  const { loanPayments } = input;
  // A typed figure holds the payment inside it: the draw hasn't lost it, so it isn't a change.
  const priorLoanPayments = hasBudgetOverride ? 0 : input.priorLoanPayments;
  // What the anchor reflects once this year is judged.
  const thisYear = {
    ssIncomeJudged: input.ssIncomeToday ?? input.ssIncome,
    loanPaymentsJudged: loanPayments / growthFactor,
  };

  // Depleted (under $1, the engine's own line — rounding can leave cents)
  // has no rate to judge.
  if (portfolioBalance < 1) {
    return {
      projectedExpenses,
      guardrailTriggered: null,
      initialWithdrawalRate,
      baseSpending: projectedExpenses,
      ...thisYear,
    };
  }

  // What's left of Social Security for the growing part of spending once it has paid the loans;
  // below 0, the portfolio pays the loans too.
  const income = input.ssIncome - loanPayments;
  // What the portfolio pays in all when the growing part is `spending`.
  const portfolioShare = (spending: number) => Math.max(0, spending - income);

  if (initialWithdrawalRate === null) {
    // First year the portfolio pays anything: capture the initial rate.
    // While Social Security covers all spending there's no rate to anchor
    // to (a 0 anchor would trip the lower guardrail), so wait.
    const share = portfolioShare(projectedExpenses);
    if (share <= 0)
      return {
        projectedExpenses,
        guardrailTriggered: null,
        initialWithdrawalRate: null,
        baseSpending: projectedExpenses,
        ...thisYear,
      };
    initialWithdrawalRate = share / portfolioBalance;
    return {
      projectedExpenses,
      guardrailTriggered: null,
      initialWithdrawalRate,
      baseSpending: projectedExpenses,
      ...thisYear,
    };
  }

  // A year SS covers all spending has no rate and no withdrawal rule; the anchor and what it
  // reflects carry through, so the next paying year rescales from the pre-cover level
  // instead of reading spending growth as a jump in the rate.
  const covered = (spending: number) => ({
    projectedExpenses: spending,
    guardrailTriggered,
    initialWithdrawalRate,
    baseSpending: spending,
    ssIncomeJudged: input.priorSsIncome,
    loanPaymentsJudged: priorLoanPayments,
  });
  if (portfolioShare(projectedExpenses) <= 0) return covered(projectedExpenses);

  // This year's initial rate, restated for a change in Social Security or the loan payments on
  // the year's spending before any rule.
  const anchor = rescaleForIncome(
    initialWithdrawalRate,
    projectedExpenses,
    input.priorSsIncome === null
      ? null
      : input.priorSsIncome - priorLoanPayments,
    thisYear.ssIncomeJudged - thisYear.loanPaymentsJudged,
    income,
    growthFactor,
  );
  initialWithdrawalRate = anchor;
  // Each rate is judged as dollars of draw, in cents, so a rate exactly on a
  // rail (5% × 0.8 of the balance) is on it, never past it by float noise.
  const drawCents = (spending: number) =>
    roundToCents(portfolioShare(spending));
  const railDraw = (rail: number) =>
    roundToCents(anchor * rail * portfolioBalance);

  // Withdrawal rule (GK06 p5): after a loss year, skip the inflation raise
  // when the raised amount's rate would be above the initial rate.
  if (
    gk.skipInflationAfterLoss &&
    input.priorYearReturn != null &&
    input.priorYearReturn < 0 &&
    !hasBudgetOverride &&
    yearIndex > 0 &&
    drawCents(projectedExpenses) > railDraw(1)
  ) {
    projectedExpenses = projectedExpenses / (1 + effectiveInflation);
    guardrailTriggered = "skip_inflation";
  }

  // Check guardrails — moves are a share of the portfolio draw.
  const draw = portfolioShare(projectedExpenses);
  // The withdrawal rule took spending under Social Security: covered too.
  if (draw <= 0) return covered(projectedExpenses);
  const judged = drawCents(projectedExpenses);
  if (judged < railDraw(gk.upperGuardrail)) {
    // Portfolio has grown — increase spending
    projectedExpenses = roundToCents(
      projectedExpenses + draw * gk.increasePercent,
    );
    guardrailTriggered = "increase";
  } else if (
    // Capital preservation is off in the Projection's final 15 years (GK06 p7).
    input.yearsToProjectionEnd >= CAPITAL_PRESERVATION_SUNSET_YEARS &&
    judged > railDraw(gk.lowerGuardrail)
  ) {
    // Portfolio has shrunk — decrease spending
    projectedExpenses = roundToCents(
      projectedExpenses - draw * gk.decreasePercent,
    );
    guardrailTriggered = "decrease";
  }

  return {
    projectedExpenses,
    guardrailTriggered,
    initialWithdrawalRate,
    baseSpending: projectedExpenses,
    ...thisYear,
  };
}

// ---------------------------------------------------------------------------
// Common interface wrapper — conforms GK to SpendingStrategyInput/Result
// ---------------------------------------------------------------------------

/**
 * Wraps applyGuytonKlinger in the common SpendingStrategy interface.
 * Used by the generic dispatcher in spending-strategy.ts.
 */
export function applyGuytonKlingerStrategy(
  params: GuytonKlingerStrategyParams | Record<string, number | boolean>,
  input: SpendingStrategyInput,
): SpendingStrategyResult {
  const p = params as GuytonKlingerStrategyParams;
  const gkParams: GuytonKlingerParams = {
    upperGuardrail: p.upperGuardrail ?? 0.8,
    lowerGuardrail: p.lowerGuardrail ?? 1.2,
    increasePercent: p.increasePercent ?? 0.1,
    decreasePercent: p.decreasePercent ?? 0.1,
    skipInflationAfterLoss: p.skipInflationAfterLoss ?? true,
  };

  const gkResult = applyGuytonKlinger({
    params: gkParams,
    projectedExpenses: input.projectedExpenses,
    loanPayments: input.loanPayments,
    portfolioBalance: input.portfolioBalance,
    ssIncome: input.ssIncome,
    ssIncomeToday: input.ssIncomeToday,
    ssGrowthFactor: input.ssGrowthFactor,
    effectiveInflation: input.effectiveInflation,
    hasBudgetOverride: input.hasBudgetOverride,
    yearIndex: input.yearIndex,
    yearsToProjectionEnd: input.yearsToProjectionEnd,
    initialWithdrawalRate: input.crossYearState.initialWithdrawalRate,
    priorYearReturn: input.crossYearState.priorYearReturn,
    priorSsIncome: input.crossYearState.priorYearSsIncome,
    priorLoanPayments: input.crossYearState.priorYearLoanPayments,
  });

  return {
    projectedExpenses: gkResult.projectedExpenses,
    action: gkResult.guardrailTriggered,
    updatedState: {
      initialWithdrawalRate: gkResult.initialWithdrawalRate,
      capturedAnchorRate:
        input.crossYearState.capturedAnchorRate ??
        gkResult.initialWithdrawalRate,
      priorYearSpending: gkResult.baseSpending,
      priorYearSsIncome: gkResult.ssIncomeJudged,
      priorYearLoanPayments: gkResult.loanPaymentsJudged,
    },
  };
}
