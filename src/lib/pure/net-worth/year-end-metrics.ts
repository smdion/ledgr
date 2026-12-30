import { WEALTH_FORMULA_INCOME_YEARS } from "@/lib/constants";
import { parseLocalDateOnly } from "@/lib/utils/date";
import { homeValueAtCostBasis } from "./home-value";
import { calculateNetWorth, wealthFormulaIncome } from "./net-worth";
import type { YearEndRow } from "./year-end-rows";
import type { FiBasis } from "./fi-basis";
import { householdAverageAge } from "@/lib/pure/household/age";

/** The income a year's Wealth Score measures against: Money Guy's average of the last three
 *  years, or of those on record. 0 in a year with no pay, which has no score. Null while any of
 *  the years averaged isn't known: `needed` names them. */
function wealthScoreIncome(
  row: YearEndRow,
  history: readonly YearEndRow[],
): { income: number | null; needed: number[] } {
  if (wealthFormulaIncome(row) === 0) return { income: 0, needed: [] };
  const averaged = history.filter(
    (h) =>
      h.year <= row.year && h.year > row.year - WEALTH_FORMULA_INCOME_YEARS,
  );
  const needed: number[] = [];
  let total = 0;
  for (const year of averaged) {
    const income = wealthFormulaIncome(year);
    if (income === null) needed.push(year.year);
    else total += income;
  }
  return {
    income: needed.length > 0 ? null : total / averaged.length,
    needed,
  };
}

/** Net worth as a share of all the income on record through a year. `years` counts the years
 *  with pay behind it: the share depends on how far back the record goes. Both shares are null
 *  with no pay on record, or while a year's income isn't known (`needed` names those years). */
export function netWorthVsIncomeEarned(
  row: Pick<YearEndRow, "year" | "netWorthMarket" | "netWorthCostBasis">,
  history: readonly YearEndRow[],
): YearEndRow["vsIncomeEarned"] {
  const needed: number[] = [];
  let earned = 0;
  let years = 0;
  for (const past of history) {
    if (past.year > row.year) continue;
    const income = wealthFormulaIncome(past);
    if (income === null) needed.push(past.year);
    else if (income > 0) {
      earned += income;
      years += 1;
    }
  }
  const known = needed.length === 0 && earned > 0;
  return {
    market: known ? row.netWorthMarket / earned : null,
    costBasis: known ? row.netWorthCostBasis / earned : null,
    years,
    needed,
  };
}

/** `planPeople`: who the plan is for today (`planPeople`). Every year reads the same people, so a
 *  past year's score doesn't depend on who was listed or grown up then. */
export function yearEndWealthMetrics(
  history: YearEndRow[],
  planPeople: { dateOfBirth: string }[],
  mortgageLoans: { isActive: boolean; propertyValuePurchase: string | null }[],
  basis: FiBasis,
) {
  history.sort((a, b) => a.year - b.year);
  for (const row of history) {
    const averageAge = householdAverageAge(planPeople, row.year);
    const { income: effectiveIncome, needed } = wealthScoreIncome(row, history);
    if (needed.length > 0) row.scoreIncomeNeeded = needed;

    const houseValueCostBasis = homeValueAtCostBasis(
      mortgageLoans,
      row.houseValue,
      row.homeImprovements,
    );
    const netWorthCostBasis =
      row.portfolioTotal +
      row.cash +
      houseValueCostBasis +
      row.otherAssets -
      row.mortgageBalance -
      row.otherLiabilities;

    const result = calculateNetWorth({
      portfolioTotal: row.portfolioTotal,
      cash: row.cash,
      homeValueEstimated: row.houseValue,
      homeValueConservative: houseValueCostBasis,
      otherAssets: row.otherAssets,
      mortgageBalance: row.mortgageBalance,
      otherLiabilities: row.otherLiabilities,
      averageAge,
      effectiveIncome,
      annualExpenses: basis.annualExpenses,
      fiRate: basis.fiRate,
      asOfDate: parseLocalDateOnly(row.yearEndDate),
      fiSpending: basis.spending,
    });

    row.wealthScoreMarket = result.wealthScoreMarket;
    row.wealthScoreCostBasis = result.wealthScoreCostBasis;
    row.fiProgress = result.fiProgress;
    row.fiTarget = result.fiTarget;
    row.netWorthMarket = result.netWorthMarket;
    row.netWorthCostBasis = netWorthCostBasis;
    row.vsIncomeEarned = netWorthVsIncomeEarned(row, history);
    row.houseValueCostBasis = houseValueCostBasis;
    row.averageAge = averageAge;
    row.effectiveIncome = effectiveIncome;
    row.annualExpenses = basis.annualExpenses;
    row.fiRate = basis.fiRate;
    row.fiRateIsDefault = basis.fiRateIsDefault;
  }
}
