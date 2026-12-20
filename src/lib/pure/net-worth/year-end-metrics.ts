import { parseLocalDateOnly } from "@/lib/utils/date";
import { parseAppSettings } from "@/lib/pure/household/app-settings";
import { homeValueAtCostBasis } from "./home-value";
import { calculateNetWorth, wealthFormulaIncome } from "./net-worth";
import type { YearEndRow } from "./year-end-rows";
import type { FiBasis } from "./fi-basis";
import { householdAverageAge } from "@/lib/pure/household/age";

/** The years' income added up; null when any year's isn't known. */
const totalIncome = (years: readonly YearEndRow[]) =>
  years.reduce<number | null>((sum, year) => {
    const income = wealthFormulaIncome(year);
    return sum === null || income === null ? null : sum + income;
  }, 0);

const unknownIncomeYears = (years: readonly YearEndRow[]) =>
  years.filter((y) => wealthFormulaIncome(y) === null).map((y) => y.year);

export function yearEndWealthMetrics(
  history: YearEndRow[],
  settings: { key: string; value: unknown }[],
  people: { dateOfBirth: string }[],
  mortgageLoans: { isActive: boolean; propertyValuePurchase: string | null }[],
  basis: FiBasis,
) {
  const setting = parseAppSettings(settings);
  const useSalaryAverage = setting("use_salary_average_3_year", 0) === 1;

  // Sort by year for cumulative lifetime earnings
  history.sort((a, b) => a.year - b.year);
  for (const [index, row] of history.entries()) {
    const averageAge = householdAverageAge(people, row.year);

    // One income for the wealth formula and lifetime earnings. An unknown year takes its
    // place in the average, and leaves it and every later year's lifetime earnings unknown.
    const soFar = history.slice(0, index + 1);
    const recent = useSalaryAverage
      ? soFar.filter((h) => wealthFormulaIncome(h) !== 0).slice(-3)
      : [];
    const averaged = recent.length > 0 ? recent : [row];
    const total = totalIncome(averaged);
    const effectiveIncome = total === null ? null : total / averaged.length;
    const lifetimeEarnings = totalIncome(soFar);
    const wealth = unknownIncomeYears(soFar);
    if (wealth.length > 0)
      row.scoreIncomeNeeded = { wealth, aaw: unknownIncomeYears(averaged) };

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
      lifetimeEarnings,
      annualExpenses: basis.annualExpenses,
      fiRate: basis.fiRate,
      asOfDate: parseLocalDateOnly(row.yearEndDate),
      fiSpending: basis.spending,
    });

    row.wealthScoreMarket = result.wealthScoreMarket;
    row.wealthScoreCostBasis = result.wealthScoreCostBasis;
    row.aawScoreMarket = result.aawScoreMarket;
    row.aawScoreCostBasis = result.aawScoreCostBasis;
    row.fiProgress = result.fiProgress;
    row.fiTarget = result.fiTarget;
    row.netWorthMarket = result.netWorthMarket;
    row.netWorthCostBasis = netWorthCostBasis;
    row.houseValueCostBasis = houseValueCostBasis;
    row.averageAge = averageAge;
    row.effectiveIncome = effectiveIncome;
    row.lifetimeEarnings = lifetimeEarnings;
    row.annualExpenses = basis.annualExpenses;
    row.fiRate = basis.fiRate;
    row.fiRateIsDefault = basis.fiRateIsDefault;
  }
}
