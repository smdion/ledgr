/**
 * Net worth with the home at market value (NW+) or cost + improvements (NW-), plus
 * Wealth Score (NW ÷ lifetime earnings), AAW (Money Guy's expected NW; ≥2 PAW,
 * ≤0.5 UAW) and FI Progress (NW ÷ expenses/FI rate).
 */
import type { NetWorthInput, NetWorthResult } from "./net-worth.types";
import { safeDivide } from "../../utils/math";
import { toNumber } from "../../utils/numbers";
import { expectedNetWorth } from "./expected-net-worth";
import { computeFiTarget, fiProgressAgainst } from "./fi-target";
import { DEFAULT_WITHDRAWAL_RATE } from "../../constants";

/** A Retirement Profile's FI rate: its stored rate, else the default 4%, marked so (no
 *  profile, or one that had no settings rows at the upgrade). */
export function profileFiRate(profile: { fiRate: string | null } | undefined) {
  const stored = profile?.fiRate;
  return stored == null
    ? { rate: DEFAULT_WITHDRAWAL_RATE, isDefault: true }
    : { rate: toNumber(stored), isDefault: false };
}

/**
 * A year's income for the wealth formula and lifetime earnings: gross pretax, else AGI
 * (it nets out pre-tax deferrals, shrinking the target for the biggest savers), else 0
 * where $0 was recorded and null where the income isn't known.
 */
export function wealthFormulaIncome(row: {
  grossIncome: number | null;
  combinedAgi: number | null;
}): number | null {
  if (row.grossIncome !== null && row.grossIncome > 0) return row.grossIncome;
  if (row.combinedAgi !== null && row.combinedAgi > 0) return row.combinedAgi;
  return row.grossIncome === null ? null : 0;
}

/** The cash to show: null, a dash, when none was ever entered. Totals count it as $0. */
export const enteredCash = (row: { cash: number; cashEntered: boolean }) =>
  row.cashEntered ? row.cash : null;

/** What is owned less what is owed. */
export const netWorthOf = (row: {
  portfolioTotal: number;
  cash: number;
  houseValue: number;
  otherAssets: number;
  mortgageBalance: number;
  otherLiabilities: number;
}) =>
  row.portfolioTotal +
  row.cash +
  row.houseValue +
  row.otherAssets -
  row.mortgageBalance -
  row.otherLiabilities;

/** Where net worth sits, as the location cards list it: the home less its mortgage, other debts
 *  as a minus. The parts add up to netWorth. */
export function netWorthLocation(row: Parameters<typeof netWorthOf>[0]) {
  return {
    investments: row.portfolioTotal,
    homeEquity: row.houseValue - row.mortgageBalance,
    cash: row.cash,
    otherAssets: row.otherAssets,
    otherDebts: 0 - row.otherLiabilities,
    netWorth: netWorthOf(row),
  };
}

export function calculateNetWorth(input: NetWorthInput): NetWorthResult {
  const warnings: string[] = [];
  const {
    portfolioTotal,
    cash,
    homeValueEstimated,
    homeValueConservative,
    otherAssets,
    mortgageBalance,
    otherLiabilities,
    averageAge,
    effectiveIncome,
    lifetimeEarnings,
    annualExpenses,
    fiRate,
    fiSpending,
  } = input;

  // Warn if mortgage exists but no home value — net worth appears artificially negative
  if (
    mortgageBalance > 0 &&
    homeValueEstimated === 0 &&
    homeValueConservative === 0
  ) {
    warnings.push(
      `Mortgage balance of $${mortgageBalance.toLocaleString()} exists but home value is $0. ` +
        `Net worth may appear artificially negative. Set a home value in mortgage settings.`,
    );
  }

  // Non-home assets (shared between NW+ and NW-)
  const liquidAssets = portfolioTotal + cash + otherAssets;
  const totalLiabilities = mortgageBalance + otherLiabilities;

  // Market value NW: uses current estimated market value for home
  const netWorthMarket = liquidAssets + homeValueEstimated - totalLiabilities;

  // Cost basis NW: uses purchase price + cumulative improvements for home
  const netWorthCostBasis =
    liquidAssets + homeValueConservative - totalLiabilities;

  // Primary display uses market value
  const netWorth = netWorthMarket;
  const totalAssets = liquidAssets + homeValueEstimated;

  // Wealth Score: net worth as % of lifetime earnings (savings efficiency)
  // Computed for both market and cost basis views; null when the earnings aren't known, or
  // there are none: a score measures net worth against pay.
  const scoreAgainst = (netWorthView: number, divisor: number | null) =>
    divisor === null ? null : safeDivide(netWorthView, divisor, null);
  const wealthScoreMarket = scoreAgainst(netWorthMarket, lifetimeEarnings);
  const wealthScoreCostBasis = scoreAgainst(
    netWorthCostBasis,
    lifetimeEarnings,
  );

  // AAW Score: Money Guy formula — (avgAge × income) / (10 + yearsUntil40)
  // Score >= 2.0 = PAW, 1.0 = AAW, <= 0.5 = UAW (thresholds, not in formula)
  // Computed for both market and cost basis views; null with no income, or none known
  const expected =
    effectiveIncome === null
      ? null
      : expectedNetWorth(averageAge, effectiveIncome);
  const aawScoreMarket = scoreAgainst(netWorthMarket, expected);
  const aawScoreCostBasis = scoreAgainst(netWorthCostBasis, expected);

  const fiTarget = computeFiTarget(annualExpenses, fiSpending, fiRate);
  const fiProgress = fiProgressAgainst(fiTarget, portfolioTotal + cash);

  return {
    netWorthMarket,
    netWorthCostBasis,
    netWorth,
    totalAssets,
    totalLiabilities,
    wealthScoreMarket,
    wealthScoreCostBasis,
    aawScoreMarket,
    aawScoreCostBasis,
    fiProgress,
    fiTarget,
    warnings,
  };
}
