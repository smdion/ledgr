/**
 * The spending strategies' shared types: what each strategy reads (SpendingStrategyInput),
 * returns (SpendingStrategyResult) and carries across years, and each one's params.
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SpendingStrategyInput {
  /** The part of the year's spending that grows (already inflation-adjusted by orchestrator): all
   *  of it but `loanPayments`. A strategy raises and cuts this part only. */
  projectedExpenses: number;
  /** The year's flat loan payments, spent on top of `projectedExpenses`. 0 when a typed figure is
   *  spent: it holds its own. */
  loanPayments: number;
  /** Total portfolio balance at start of year (pre-withdrawal). */
  portfolioBalance: number;
  /** The year's raise-strategy spending growth: the inflation path's `postRate`. */
  effectiveInflation: number;
  /** CPI inflation rate — used for inflation-adjusted floors to maintain real
   *  purchasing power independently of the Spending raise setting. */
  cpiInflation: number;
  /** A trial's realized CPI since retirement began; null/absent = the plan's
   *  flat `cpiInflation` every year. */
  cpiGrowthSinceStart?: number | null;
  /** Whether a budget override is active this year. */
  hasBudgetOverride: boolean;
  /** Year index (0-based from projection start). */
  yearIndex: number;
  /** Years from this year to the Projection's final year (0 in the final year). */
  yearsToProjectionEnd: number;
  /** The plan's age this year (the primary person's). */
  age: number;
  /** The youngest person's age (VPW: a couple uses the younger spouse's). */
  youngestAge?: number;
  /** Social Security paid this year (what it covers of spending). */
  ssIncome: number;
  /** The same benefits in today's dollars, and this year's growth since
   *  the input's year — Guyton-Klinger compares benefits in today's dollars
   *  so a cost-of-living raise never reads as a benefit starting. */
  ssIncomeToday?: number;
  ssGrowthFactor?: number;
  /** This year's stock share of the portfolio (0–1), from the allocation
   *  glide path; absent when the household has no asset classes. */
  stockShare?: number;
  /** RMD Spending's owners this year, built on demand (`rmdOwnersOf`). */
  rmdOwners: () => readonly RmdOwnerShare[];
  /** Cross-year state from the orchestrator. */
  crossYearState: SpendingCrossYearState;
}

/** One owner's part of the retirement balance, their age this year and their RMD start age. */
export interface RmdOwnerShare {
  balance: number;
  age: number;
  startAge: number;
}

export interface SpendingCrossYearState {
  /** Initial withdrawal rate (set on first decumulation year). */
  initialWithdrawalRate: number | null;
  /** Guyton-Klinger's anchor as first captured, never rescaled; the run's result reports it
   *  (strategyAnchorRate) and no strategy reads it. Null until captured. */
  capturedAnchorRate: number | null;
  /** Initial withdrawal dollar amount (set on first decumulation year); Spending Decline's
   *  base, which a typed year re-sets. */
  initialWithdrawalAmount: number | null;
  /** Prior year's portfolio return rate. Null for first year. */
  priorYearReturn: number | null;
  /** Prior year's spending amount. Null for first year. */
  priorYearSpending: number | null;
  /** Balance history for endowment rolling average. */
  balanceHistory: number[];
  /** Count of decumulation years elapsed (for spending decline). */
  decumulationYearCount: number;
  /** Social Security in today's dollars that Guyton-Klinger's anchor reflects (rescaled when a
   *  benefit starts or stops). Null before the first decumulation year. */
  priorYearSsIncome: number | null;
  /** The loan payments in today's dollars that the same anchor reflects. */
  priorYearLoanPayments: number;
  /** RMD Spending's budget path (the Retirement budget without its loan payments, grown by CPI),
   *  written every year, so a year the formula sized never becomes the budget. Null before the
   *  first decumulation year. */
  rmdBudget: number | null;
}

export interface SpendingStrategyResult {
  /** This year's amount — the growing part of spending, or the portfolio withdrawal (see
   *  `amountKind`). `strategyYearSpending` adds the loan payments. */
  projectedExpenses: number;
  /** Whether the amount is household spending (SS pays part; default) or the portfolio draw.
   *  May switch by year; the household's `ssInAmount` can still treat a portfolio_withdrawal
   *  amount as spending. */
  amountKind?: "spending" | "portfolio_withdrawal";
  /** Action label (e.g. 'increase', 'decrease', 'floor_applied'). */
  action: string | null;
  /** Updates to merge into cross-year state. */
  updatedState: Partial<SpendingCrossYearState>;
}

// ---------------------------------------------------------------------------
// Per-strategy typed params — one interface per strategy that has params
// ---------------------------------------------------------------------------

/** Forgo Inflation After Loss: no configurable params. */
export type ForgoInflationParams = Record<string, never>;

/** Required Withdrawal Spending params. */
export interface RmdSpendingParams {
  rmdMultiplier: number;
  /** Social Security comes out of the amount (absent: it comes on top). */
  ssInAmount?: boolean | null;
}

/** Guyton-Klinger guardrail params. */
export interface GuytonKlingerStrategyParams {
  upperGuardrail: number;
  lowerGuardrail: number;
  increasePercent: number;
  decreasePercent: number;
  skipInflationAfterLoss: boolean;
}

/** Spending Decline params. */
export interface SpendingDeclineParams {
  annualDeclineRate: number;
}

/** Constant Percentage params. */
export interface ConstantPercentageParams {
  withdrawalPercent: number;
  floorPercent: number;
}

/** Endowment params. */
export interface EndowmentParams {
  withdrawalPercent: number;
  rollingYears: number;
  floorPercent: number;
}

/** Variable Percentage Withdrawal params. */
export interface VpwParams {
  /** The most the percentage reaches. */
  cap: number;
  /** The age the table runs to. */
  endAge: number;
  /** Real returns VPW assumes for stocks and bonds. */
  stockReturn: number;
  bondReturn: number;
  /** Stock share used when the projection has no allocation. */
  stockShare: number;
}

/** Vanguard Dynamic (Floor & Ceiling) params. */
export interface VanguardDynamicParams {
  basePercent: number;
  ceilingPercent: number;
  floorPercent: number;
}
