/** The figures on Retirement: the Projection, the Simulation and Coast FIRE;
 *  and Brokerage, which shows the same years' Portfolio money. */
import type { RouterOutputs } from "@/lib/trpc";
import { by, page, table, type Raw, type Read } from "./figures";

export type Projection = NonNullable<
  RouterOutputs["projection"]["computeProjection"]["result"]
>;
type Year = Projection["projectionByYear"][number];
type Account = Year["individualAccountBalances"][number];

const retired = (y: Year) => (y.phase === "decumulation" ? y : undefined);
const working = (y: Year) => (y.phase === "accumulation" ? y : undefined);

/** Names a part of an account: two parts can share the account's name. */
const accountName = (a: Account) =>
  [a.name, a.ownerName ?? "no owner", a.taxType, a.parentCategory].join(", ");

/** Every account's value in every year, under the account's name. */
export function byAccount(years: Year[], value: (a: Account) => Raw) {
  const out: Record<string, Record<string, Raw>> = {};
  for (const y of years)
    for (const [name, amount] of Object.entries(
      by(y.individualAccountBalances, accountName, value),
    ))
      (out[name] ??= {})[y.year] = amount;
  return out;
}

/** The page name projectionFigures' figures are saved under. */
export const YEARS_PAGE = "Retirement by year";

/** The figures of one projection: the Retirement page's year table. */
export function projectionFigures(result: Projection | null | undefined) {
  const years = result?.projectionByYear ?? [];
  return page({
    "First year's withdrawal, a year": result?.sustainableWithdrawal,
    "Spending in the first retired year":
      result?.firstDecumulationYearStatedNeed,
    "Year the money runs out": result?.retirementDepletionYear,
    "Year each account type runs out": by(
      result?.accountDepletions,
      (d) => [d.category, d.subType].filter(Boolean).join(" "),
      (d) => d.depletionYear,
    ),
    ...table(years, (y) => y.year, {
      Phase: (y) => y.phase,
      Pay: (y) => working(y)?.projectedSalary,
      "Your contributions": (y) => working(y)?.totalEmployee,
      "Employer match": (y) => working(y)?.totalEmployer,
      "Contributions to Roth": (y) => working(y)?.totalRoth,
      "Contributions to Traditional": (y) => working(y)?.totalTraditional,
      "Contributions over a limit, to brokerage": (y) =>
        working(y)?.overflowToBrokerage,
      "Spending before retirement": (y) => working(y)?.projectedExpenses,
      "Need before withdrawals start": (y) => working(y)?.gapDraw?.need,
      "Drawn before withdrawals start": (y) => working(y)?.gapDraw?.withdrawal,
      "Tax on that draw": (y) => working(y)?.gapDraw?.taxCost,
      "Need that draw left unmet": (y) => working(y)?.gapDraw?.unmetNeed,
      "Pay in that year": (y) => working(y)?.gapDraw?.pay,
      "Social Security in that year": (y) => working(y)?.gapDraw?.ssIncome,
      "Tax on that year's income": (y) => working(y)?.gapDraw?.taxOnIncome,
      "Paycheck deductions in that year": (y) =>
        working(y)?.gapDraw?.paycheckDeductions,
      "Retirement budget": (y) => retired(y)?.budgetOnlyExpenses,
      Spending: (y) => retired(y)?.spending,
      "Need after tax": (y) => retired(y)?.afterTaxNeed,
      Withdrawal: (y) => retired(y)?.totalWithdrawal,
      "Withdrawal from Roth": (y) => retired(y)?.totalRothWithdrawal,
      "Withdrawal from Traditional": (y) =>
        retired(y)?.totalTraditionalWithdrawal,
      "Withdrawal asked for": (y) => retired(y)?.targetWithdrawal,
      "Need not met": (y) => retired(y)?.unmetNeed,
      "Need not met is enough to warn": (y) => retired(y)?.unmetNeedMaterial,
      "Need not met because money is locked": (y) =>
        retired(y)?.penaltyAvoidedShortfall,
      "Room for Traditional in the bracket": (y) =>
        retired(y)?.bracketRoom?.traditionalCap,
      "Other taxable income in the bracket": (y) =>
        retired(y)?.bracketRoom?.otherTaxableIncome,
      "Standard deduction": (y) => retired(y)?.standardDeduction,
      "Room for gains taxed at 0%": (y) =>
        retired(y)?.brokerageZeroLtcgCapacity,
      "Tax on the withdrawal": (y) => retired(y)?.taxCost,
      "Tax on Social Security": (y) => retired(y)?.ssTaxCost,
      "Effective tax rate": (y) => retired(y)?.effectiveTaxRate,
      "Investment income tax": (y) => retired(y)?.niitAmount,
      "Capital gains rate": (y) => retired(y)?.ltcgRate,
      "Early-withdrawal penalty": (y) => retired(y)?.penaltyCost,
      "Medicare surcharge": (y) => retired(y)?.irmaaCost,
      "Medicare surcharge on top of the budget": (y) => retired(y)?.irmaaPaid,
      "Social Security": (y) => retired(y)?.ssIncome,
      "Taxable Social Security": (y) => retired(y)?.taxableSS,
      "Social Security by person": (y) =>
        by(
          retired(y)?.ssIncomeByPerson,
          (person) => person.personName,
          (person) => person.amount,
        ),
      "Required withdrawal": (y) => retired(y)?.rmdAmount,
      "Required withdrawal by person": (y) =>
        by(
          retired(y)?.rmdByPerson,
          (person) => person.personName,
          (person) => person.amount,
        ),
      "Required withdrawal not taken": (y) => retired(y)?.rmdShortfallAmount,
      "Required withdrawal past the need": (y) => retired(y)?.rmdExcessAmount,
      "Reinvested from required withdrawals": (y) => retired(y)?.reinvested.rmd,
      "Reinvested from Social Security": (y) =>
        retired(y)?.reinvested.socialSecurity,
      "Given to charity from an IRA": (y) => retired(y)?.qcdAmount,
      "Converted to Roth": (y) => retired(y)?.rothConversionAmount,
      "Tax on the conversion": (y) => retired(y)?.rothConversionTaxCost,
      "Conversion target not reached": (y) => retired(y)?.rmdSmoothingShortfall,
      "Spending strategy's step": (y) => retired(y)?.strategyAction,
      "Retirement balance": (y) => y.retirementBalance,
      "All accounts": (y) => y.allAccountsBalance,
      "Growth rate": (y) => y.annualizedReturnRate,
      "Price level": (y) => y.priceLevel,
      "Balance: Traditional": (y) => y.balanceByTaxType.preTax,
      "Balance: Roth": (y) => y.balanceByTaxType.taxFree,
      "Balance: HSA": (y) => y.balanceByTaxType.hsa,
      "Balance: Brokerage": (y) => y.balanceByTaxType.afterTax,
      "Brokerage cost basis": (y) => y.balanceByTaxType.afterTaxBasis,
    }),
    "By account: balance": byAccount(years, (a) => a.balance),
    "By account: your contribution": byAccount(years, (a) => a.contribution),
    "By account: contributed from over a limit": byAccount(
      years,
      (a) => a.overflowContribution,
    ),
    "By account: employer match": byAccount(years, (a) => a.employerMatch),
    "By account: growth": byAccount(years, (a) => a.growth),
    "By account: withdrawal": byAccount(years, (a) => a.draw?.withdrawal),
    "By account: withdrawn with a penalty": byAccount(
      years,
      (a) => a.draw?.penalized?.amount,
    ),
    "By account: cost basis": byAccount(years, (a) => a.costBasis),
    "By account: Roth basis left": byAccount(
      years,
      (a) => a.roth?.basisRemaining,
    ),
    "By account: open without a penalty": byAccount(
      years,
      (a) => a.draw?.penaltyFreeAmount,
    ),
  });
}

export function planFigures(read: Read) {
  const plan = read("projection.computeProjection");
  const settings = plan?.settings;
  return page({
    "Retirement year": settings?.retirementYear,
    "Retirement age": settings?.retirementAge,
    "Yearly spending now": plan?.annualExpenses,
    "Household pay": plan?.combinedSalary,
    "Starting balance by tax type": plan?.portfolioByTaxType,
    "Growth rate now": plan?.returnRateSummary?.currentRate,
    "Growth rate in retirement": plan?.returnRateSummary?.postRetirementRate,
    "Social Security a month from the start age, own": by(
      plan?.perPersonSettings,
      (person) => person.name,
      (person) => person.socialSecurityMonthlyAtStart,
    ),
    // Here and not with the other years: the years name a person by id only.
    "Pay by person": by(
      plan?.people,
      (person) => person.name,
      (person) =>
        by(
          plan?.result?.projectionByYear,
          (y) => y.year,
          (y) => working(y)?.projectedSalaryByPerson?.[person.id],
        ),
    ),
  });
}

export function simulationFigures(read: Read) {
  const result = read("projection.computeSimulation")?.result;
  return page({
    "Portfolio Survival": result?.successRate,
    "Lifetime Stability": result?.budgetStabilityRate,
    "Runs that fail, by reason": result?.failureReasonRates,
    "Age a failing run fails, middle": result?.distributions.failureAge?.median,
    "Deepest cut": result?.worstCase?.deepestCut,
    "End balance": result?.distributions.terminalBalance,
    "End balance, today's dollars": result?.today.terminalBalance,
    "First year's withdrawal": result?.distributions.sustainableWithdrawal,
    "First year's withdrawal, today's dollars":
      result?.distributions.sustainableWithdrawalPV,
    ...table(result?.percentileBands, (y) => y.year, {
      "Balance, low": (y) => y.p25,
      "Balance, middle": (y) => y.p50,
      "Balance, high": (y) => y.p75,
      "Balance, 5% of runs are below": (y) => y.p5,
      "Balance, 95% of runs are below": (y) => y.p95,
      "Example run, low": (y) => y.exampleRuns?.low,
      "Example run, middle": (y) => y.exampleRuns?.middle,
      "Example run, high": (y) => y.exampleRuns?.high,
      "Runs that lost money": (y) => y.assumptions?.lostMoneyShare,
    }),
    ...table(result?.today.percentileBands, (y) => y.year, {
      "Today's dollars, low": (y) => y.p25,
      "Today's dollars, middle": (y) => y.p50,
      "Today's dollars, high": (y) => y.p75,
      "Example run in today's dollars, low": (y) => y.exampleRuns?.low,
      "Example run in today's dollars, middle": (y) => y.exampleRuns?.middle,
      "Example run in today's dollars, high": (y) => y.exampleRuns?.high,
    }),
    "Spending against the budget, middle": by(
      result?.spendingStabilityBands?.budgetRatio,
      (y) => y.year,
      (y) => y.p50,
    ),
    "Runs that cut spending": by(
      result?.spendingStabilityBands?.budgetRatio,
      (y) => y.year,
      (y) => y.breachRate,
    ),
  });
}

export function coastFireFigures(read: Read) {
  const fixed = read("projection.computeCoastFire")?.result;
  const simulated = read("projection.computeCoastFireSimulation")?.result;
  const probe = read("projection.computeCoastFireProbe")?.result;
  return page({
    "Fixed-return plan: verdict": fixed?.status,
    "Fixed-return plan: age": fixed?.coastFireAge,
    "Balance at the end": fixed?.endRetirementBalance,
    "Balance at the end, today's dollars": fixed?.endRetirementBalanceToday,
    "First year's withdrawal": fixed?.sustainableWithdrawal,
    "First year's withdrawal, today's dollars":
      fixed?.sustainableWithdrawalToday,
    "Spending at retirement": fixed?.projectedExpensesAtRetirement,
    "Spending at retirement, today's dollars":
      fixed?.projectedExpensesAtRetirementToday,
    "Simulated: verdict": simulated?.status,
    "Simulated: age": simulated?.coastFireAge,
    "Simulated: survival at that age": simulated?.successRate,
    "Simulated: survival if saving stops now": simulated?.stopNowSuccessRate,
    "Simulated: end balance": simulated?.mcResult?.medianEndBalance,
    "An age you pick: age": probe?.probeAge,
    "An age you pick: survival": probe?.successRate,
    "An age you pick: passes": probe?.passes,
    "An age you pick: end balance": probe?.mcResult?.medianEndBalance,
  });
}
