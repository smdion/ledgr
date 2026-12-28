/** The figures on the pages about money held and money owed: Budget, Savings,
 *  Net Worth, Assets, Liabilities, House, Portfolio, Performance, Historical. */
import { by, page, table, type Read } from "./figures";

export function budgetFigures(read: Read) {
  const summary = read("budget.computeActiveSummary");
  const columns = summary?.allColumnResults?.map((column, i) => ({
    ...column,
    name: summary.columnLabels?.[i] ?? `Column ${i + 1}`,
  }));
  return page({
    ...table(columns, (c) => c.name, {
      "Monthly total": (c) => c.totalMonthly,
      Essential: (c) => c.essentialTotal,
      Discretionary: (c) => c.discretionaryTotal,
      "By category": (c) =>
        by(
          c.categories,
          (category) => category.name,
          (category) => category.total,
        ),
    }),
    "Yearly total": summary?.weightedAnnualTotal,
    "Monthly take-home": summary?.netMonthlyIncome,
    ...table(read("budget.computeProfileTotals"), (p) => p.name, {
      "Profile: monthly spending": (p) => p.weightedMonthlySpending,
      "Profile: monthly savings": (p) => p.monthlySavings,
      "Profile: monthly take-home": (p) => p.netMonthly,
      "Profile: left over": (p) => p.unspentMonthly,
    }),
  });
}

export function savingsFigures(read: Read) {
  const summary = read("savings.computeSummary");
  const fund = summary?.efund;
  return page({
    "Emergency fund": fund?.trueBalance,
    "Emergency fund with loans repaid": fund?.balanceWithRepay,
    "Emergency fund target": fund?.targetAmount,
    "Emergency fund still needed": fund?.neededAfterRepay,
    "Emergency fund months covered": fund?.monthsCovered,
    "Essential monthly spending": fund?.essentialMonthlyExpenses,
    "Total saved": summary?.savings.totalSaved,
    ...table(summary?.savings.goals, (g) => g.name, {
      "Goal: saved": (g) => g.current,
      "Goal: target": (g) => g.target,
      "Goal: monthly": (g) => g.monthlyAllocation,
      "Goal: progress": (g) => g.progress,
    }),
    "Money left each month": read("savings.computeMonthlyLeft"),
    "Take-home of an extra paycheck": by(
      read("savings.extraPaycheckRouting.list"),
      (job) => `${job.personName}, ${job.employerName}`,
      (job) => job.netPay?.perCheck,
    ),
  });
}

export function netWorthFigures(read: Read) {
  const summary = read("netWorth.computeSummary");
  const result = summary?.result;
  const comparison = read("netWorth.computeComparison");
  const milestones = read("milestones.computeInputs");
  return page({
    "Net worth": result?.netWorth,
    "Net worth at cost basis": result?.netWorthCostBasis,
    "Total assets": result?.totalAssets,
    "Total liabilities": result?.totalLiabilities,
    "Investment total": summary?.portfolioTotal,
    "Investments by tax type": summary?.portfolioByTaxLocation,
    "Home value": summary?.homeValueEstimated,
    "Home at cost basis": result?.homeValueConservative,
    "Mortgage balance": summary?.mortgageBalance,
    Cash: summary?.cash,
    "Other assets": summary?.otherAssets,
    "Other liabilities": summary?.otherLiabilities,
    "FI target": summary?.fiTarget,
    "FI progress": result?.fiProgress,
    "Wealth score": result?.wealthScoreMarket,
    "Wealth score at cost basis": result?.wealthScoreCostBasis,
    "Accumulator score": result?.aawScoreMarket,
    "Accumulator score at cost basis": result?.aawScoreCostBasis,
    ...table(comparison?.categories, (c) => c.label, {
      "Compared with January 1: then": (c) => c.from,
      "Compared with January 1: now": (c) => c.to,
      "Compared with January 1: change": (c) => c.delta,
    }),
    ...table(read("netWorth.listHistory")?.years, (y) => y.year, {
      "By year: net worth": (y) => y.netWorth,
      "By year: assets": (y) => y.totalAssets,
      "By year: liabilities": (y) => y.totalLiabilities,
      "By year: home value": (y) => y.houseValue,
      "By year: home at cost basis": (y) => y.houseValueCostBasis,
      "By year: net worth at cost basis": (y) => y.netWorthCostBasis,
    }),
    ...table(milestones?.years, (y) => y.year, {
      "Milestones: average age": (y) => y.age,
      "Milestones: money you can reach": (y) => y.liquid,
      "Milestones: retirement money": (y) => y.retirement,
      "Milestones: accumulator score": (y) => y.wealthScore,
      "Milestones: FI progress": (y) => y.fiProgress,
    }),
    "Milestones: FI target": milestones?.fiTarget,
  });
}

export function assetFigures(read: Read) {
  const assets = read("assets.computeSummary");
  return page({
    "Total assets": assets?.current.totalAssets,
    Cash: assets?.current.cash,
    "Home value": assets?.current.houseValue,
    "Home equity": assets?.current.houseEquity,
    "Home improvements": assets?.current.homeImprovements,
    "Other assets": assets?.current.otherAssetsTotal,
    ...table(assets?.history, (y) => y.year, {
      "By year: total": (y) => y.totalAssets,
      "By year: home improvements": (y) => y.homeImprovements,
    }),
  });
}

/** A schedule month's date is typed as the text a browser gets, and is still
 *  a Date in a direct call. */
const monthOf = (month: { date: string }) => new Date(month.date);
const inDecember = (month: { date: string }) =>
  monthOf(month).getUTCMonth() === 11;

export function liabilityFigures(read: Read) {
  const debts = read("debts.computeSummary");
  const mortgage = read("mortgage.computeActiveSummary");
  return page({
    "Other debts": debts?.total,
    "Credit cards": debts?.creditCardMapped,
    ...table(read("debts.list"), (d) => d.name, {
      "Debt: balance": (d) => d.currentBalance,
      "Debt: monthly payment": (d) => d.monthlyPayment,
      "Debt: months left": (d) => d.months,
      "Debt: paid off": (d) => d.payoffMonth,
    }),
    "Mortgage balance": mortgage?.mortgageBalance,
    ...table(mortgage?.result?.loans, (loan) => loan.name, {
      "Loan: balance": (loan) => loan.currentBalance,
      "Loan: monthly payment": (loan) => loan.monthlyPI,
      "Loan: months left": (loan) => loan.remainingMonths,
      "Loan: months ahead": (loan) => loan.monthsAheadOfSchedule,
      "Loan: paid off": (loan) => loan.payoffDate,
      "Loan: share paid": (loan) => loan.payoffPercent,
      "Loan: interest paid": (loan) => loan.totalInterestPaid,
      "Loan: interest over its life": (loan) => loan.totalInterestLife,
      "Loan: interest saved": (loan) => loan.totalInterestSaved,
      // Each December: every month would be 360 numbers that move together.
      "Loan: balance at year end": (loan) =>
        by(
          loan.amortizationSchedule.filter(inDecember),
          (m) => monthOf(m).getUTCFullYear(),
          (m) => m.balance,
        ),
      "Loan: December's interest": (loan) =>
        by(
          loan.amortizationSchedule.filter(inDecember),
          (m) => monthOf(m).getUTCFullYear(),
          (m) => m.interest,
        ),
    }),
  });
}

export function portfolioFigures(read: Read) {
  const summary = read("projection.readings.getPortfolio");
  const current = read("investments.getCurrentBalances")?.summary;
  const holdings = read("investments.getHoldingsOverview");
  const flows = read("investments.computeSnapshotFlows");
  return page({
    Total: summary?.total,
    "By account": by(
      read("netWorth.computeSummary")?.portfolioAccounts,
      (a) => `${a.accountLabel}, ${a.taxType}, ${a.category}`,
      (a) => a.amount,
    ),
    "By account type": by(
      summary?.byAccountType,
      (row) => row.label,
      (row) => row.amount,
    ),
    "By person": by(
      summary?.byPerson,
      (row) => row.label,
      (row) => row.amount,
    ),
    "Snapshot totals": by(
      read("netWorth.listSnapshotTotals"),
      (snapshot) => snapshot.date,
      (snapshot) => snapshot.total,
    ),
    "Linked accounts: total now": current?.total,
    "Linked accounts: change since the snapshot": current?.sinceSnapshot,
    "Money added since January 1": flows?.added,
    "Holdings: total": holdings?.allocation.total,
    "Holdings: yearly cost": holdings?.cost.yearlyCost,
    ...table(holdings?.mix.classes, (c) => c.name, {
      "Holdings: value": (c) => c.value,
      "Holdings: share": (c) => c.share,
      "Holdings: target share": (c) => c.targetPct,
      "Holdings: distance from the target": (c) => c.drift,
    }),
    "Expected return, low": by(
      read("investments.computeYearReturnRanges")?.ranges,
      (range) => range.year,
      (range) => range.low,
    ),
    "Expected return, high": by(
      read("investments.computeYearReturnRanges")?.ranges,
      (range) => range.year,
      (range) => range.high,
    ),
  });
}

/** One household has a typed and closed year (pin-runs.ts seedRecorded); the
 *  others have this year's two balances. What closing a year writes is saved
 *  in `__sync__/finalize`. */
export function performanceFigures(read: Read) {
  const summary = read("performance.computeSummary");
  const close = read("performance.getYearCloseFigures");
  const lifetime = summary?.lifetimeTotals;
  const untyped = new Set(
    summary?.annualRows.filter((r) => r.nothingTyped).map((r) => r.year),
  );
  /** Missing in a year nobody typed into, as the page's dash is. */
  const typed = (r: { year: number }, amount: number) =>
    untyped.has(r.year) ? null : amount;
  return page({
    "Lifetime: gains": lifetime?.gains,
    "Lifetime: contributions": lifetime?.contributions,
    "Lifetime: match": lifetime?.match,
    ...table(summary?.annualRows, (r) => `${r.year}, ${r.category}`, {
      "By year: beginning": (r) => r.beginningBalance,
      "By year: contributions": (r) => typed(r, r.totalContributions),
      "By year: match": (r) => typed(r, r.employerContributions),
      "By year: gain": (r) => typed(r, r.yearlyGainLoss),
      "By year: ending": (r) => r.endingBalance,
      "By year: return": (r) => r.annualReturnPct,
    }),
    ...table(
      summary?.accountRows,
      (r) => `${r.year}, ${r.accountLabel}, ${r.parentCategory}`,
      {
        "Account: beginning": (r) => r.beginningBalance,
        "Account: contributions": (r) => typed(r, r.totalContributions),
        "Account: gain": (r) => typed(r, r.yearlyGainLoss),
        "Account: ending": (r) => r.endingBalance,
        "Account: return": (r) => r.annualReturnPct,
      },
    ),
    "Closing the year: cash": close?.cash,
    "Closing the year: home value": close?.houseValue,
    "Closing the year: mortgage balance": close?.mortgageBalance,
    "Closing the year: other assets": close?.otherAssets,
    "Closing the year: other liabilities": close?.otherLiabilities,
    "Closing the year: income": close?.income.estimate,
    "Closing the year: income by person": by(
      close?.income.known,
      (person) => person.name,
      (person) => person.amount,
    ),
  });
}

export function historicalFigures(read: Read) {
  return page(
    table(read("historical.computeSummary")?.history, (y) => y.year, {
      "Gross income": (y) => y.grossIncome,
      "Pay so far this year": (y) => y.paySoFar,
      "Pay by person": (y) =>
        y.salaryDetails &&
        by(
          Object.entries(y.salaryDetails),
          ([name]) => name,
          ([, pay]) => pay.total,
        ),
      "Lifetime earnings": (y) => y.lifetimeEarnings,
      "Yearly spending": (y) => y.annualExpenses,
      "Net worth": (y) => y.netWorth,
      "Investment total": (y) => y.portfolioTotal,
      "Investments by account type": (y) => y.portfolioByType,
      "FI target": (y) => y.fiTarget,
      "FI progress": (y) => y.fiProgress,
      "Average age": (y) => y.averageAge,
      "End of year by category": (y) =>
        y.performanceByCategory &&
        by(
          Object.entries(y.performanceByCategory),
          ([category]) => category,
          ([, row]) => row.endingBalance,
        ),
    }),
  );
}
