import { parseLocalDateOnly } from "@/lib/utils/date";
import { parseAppSettings } from "@/lib/pure/household/app-settings";
import { homeValueAtCostBasis } from "./home-value";
import { calculateNetWorth, wealthFormulaIncome } from "./net-worth";
import type { NetWorthInput } from "./net-worth.types";
import type { YearEndRow } from "./year-end-rows";
import type { FiBasis } from "./fi-basis";
import { fiSpendingBasisOf } from "./fi-target";
import { householdAverageAge } from "@/lib/pure/household/age";

export function yearEndWealthMetrics(
  history: YearEndRow[],
  settings: { key: string; value: unknown }[],
  people: { dateOfBirth: string }[],
  mortgageLoans: { isActive: boolean; propertyValuePurchase: string | null }[],
  basis: FiBasis,
) {
  const setting = parseAppSettings(settings);
  const useSalaryAverage = setting("use_salary_average_3_year", 0) === 1;
  const fiSpendingBasis = fiSpendingBasisOf(basis.spending);

  // Sort by year for cumulative lifetime earnings
  history.sort((a, b) => a.year - b.year);
  let cumulativeEarnings = 0;

  for (const row of history) {
    const averageAge = householdAverageAge(people, row.year);

    // One income definition for both the wealth formula and lifetime
    // earnings: gross pretax income (AGI only where gross wasn't recorded).
    const yearIncome = wealthFormulaIncome(row);

    let effectiveIncome = yearIncome;
    if (useSalaryAverage) {
      const recent = history
        .filter((h) => h.year <= row.year && wealthFormulaIncome(h) > 0)
        .sort((a, b) => b.year - a.year)
        .slice(0, 3);
      if (recent.length > 0) {
        effectiveIncome =
          recent.reduce((s, h) => s + wealthFormulaIncome(h), 0) /
          recent.length;
      }
    }

    cumulativeEarnings += yearIncome;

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

    // Call calculateNetWorth — single computation path for all metrics
    const nwInput: NetWorthInput = {
      portfolioTotal: row.portfolioTotal,
      cash: row.cash,
      homeValueEstimated: row.houseValue,
      homeValueConservative: houseValueCostBasis,
      otherAssets: row.otherAssets,
      mortgageBalance: row.mortgageBalance,
      otherLiabilities: row.otherLiabilities,
      averageAge,
      effectiveIncome,
      lifetimeEarnings: cumulativeEarnings,
      annualExpenses: basis.annualExpenses,
      fiRate: basis.fiRate,
      asOfDate: parseLocalDateOnly(row.yearEndDate),
      fiSpending: basis.spending,
    };
    const result = calculateNetWorth(nwInput);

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
    row.lifetimeEarnings = cumulativeEarnings;
    row.annualExpenses = basis.annualExpenses;
    row.fiRate = basis.fiRate;
    row.fiRateIsDefault = basis.fiRateIsDefault;
    row.fiSpendingBasis = fiSpendingBasis;
  }
}
