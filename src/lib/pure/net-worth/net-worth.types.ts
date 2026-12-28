/** calculateNetWorth's input and result: net worth at market and at
 *  cost, wealth scores and FI progress. */
import type { FiSpending } from "./fi-target";

export type NetWorthInput = {
  portfolioTotal: number;
  cash: number;
  homeValueEstimated: number; // current market estimate (for NW+)
  homeValueConservative: number; // purchase price + improvements (for NW-)
  otherAssets: number;
  mortgageBalance: number; // current amortized balance
  otherLiabilities: number;
  averageAge: number; // average of all people's ages (was: primary person only)
  effectiveIncome: number | null; // wealthFormulaIncome, optionally 3yr averaged; null: not known
  lifetimeEarnings: number | null; // the same income, added up through this year; null: some year's isn't known
  annualExpenses: number;
  fiRate: number; // e.g. 0.04 for the 4% rule: the active Retirement Profile's FI rate
  asOfDate: Date;
  /** The spending the FI target covers (annualExpenses in Today's Budget mode). */
  fiSpending: FiSpending;
};

export type NetWorthResult = {
  netWorthMarket: number; // uses current market value for home
  netWorthCostBasis: number; // uses purchase price + improvements for home
  netWorth: number; // alias for netWorthMarket (primary display)
  totalAssets: number;
  totalLiabilities: number;
  /** Each score is null with no income, or none known. */
  wealthScoreMarket: number | null; // netWorthMarket / lifetimeEarnings
  wealthScoreCostBasis: number | null; // netWorthCostBasis / lifetimeEarnings
  aawScoreMarket: number | null; // Money Guy formula using market NW
  aawScoreCostBasis: number | null; // Money Guy formula using cost basis NW
  /** Null with fiTarget: Social Security covers the Retirement budget. */
  fiProgress: number | null;
  fiTarget: number | null;
  warnings: string[];
};
