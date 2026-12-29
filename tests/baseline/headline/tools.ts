/** The figures on Tools, Relocation, Tax optimization and Tax Buckets, and the
 *  ones the chat answers from. */
import { anyShape, by, page, table, type Page, type Read } from "./figures";

export function planCheckFigures(read: Read) {
  const stress = read("projection.computeStressTest");
  const diagnosis = read("projection.computeStrategyAnalysis");
  return page({
    "Stress test, your plan: nest egg": stress?.plan?.nestEggToday,
    "Stress test, your plan: withdrawal": stress?.plan?.sustainableWithdrawal,
    "Stress test, your plan: first-year rate": stress?.plan?.firstYearRate,
    "Stress test, your plan: runs out at": stress?.plan?.failureAge,
    ...table(stress?.scenarios, (s) => s.label, {
      "Stress test: nest egg": (s) => s.nestEggToday,
      "Stress test: withdrawal": (s) => s.sustainableWithdrawal,
      "Stress test: first-year rate": (s) => s.firstYearRate,
      "Stress test: runs out at": (s) => s.failureAge,
    }),
    ...table(
      read("projection.computeStrategyComparison")?.strategies,
      (s) => s.label,
      {
        "Strategy: survival": (s) => s.successRate,
        "Strategy: stability": (s) => s.budgetStabilityRate,
        "Strategy: first-year spending": (s) => s.year1Spending,
        "Strategy: average spending": (s) => s.avgAnnualSpending,
        "Strategy: first-year withdrawal": (s) => s.year1Withdrawal,
        "Strategy: average withdrawal": (s) => s.avgAnnualWithdrawal,
        "Strategy: smallest withdrawal": (s) => s.minAnnualWithdrawal,
        "Strategy: largest withdrawal": (s) => s.maxAnnualWithdrawal,
        "Strategy: left at the end": (s) => s.legacyAmount,
        "Strategy: runs out at": (s) => s.failureAge,
        "Strategy: spending by year": (s) =>
          by(
            s.yearByYear,
            (y) => y.year,
            (y) => y.yearlySpending,
          ),
        "Strategy: balance by year": (s) =>
          by(
            s.yearByYear,
            (y) => y.year,
            (y) => y.retirementBalance,
          ),
      },
    ),
    "Plan check": diagnosis?.diagnosis,
    "Plan check: survival": diagnosis?.baseline?.successRate,
    "Plan check: stability": diagnosis?.baseline?.stabilityRate,
  });
}

/** Relocation is asked four ways (procedures.ts), so each has its figures. */
const RELOCATIONS = {
  "Relocation, no changes": undefined,
  "Relocation, spending changed by year": "year-adjustments",
  "Relocation, large purchases": "large-purchases",
};

export function relocationPages(read: Read): Record<string, Page> {
  const pages: Record<string, Page> = {};
  for (const [name, variant] of Object.entries(RELOCATIONS))
    pages[name] = {
      ...relocationCosts(read, variant),
      ...relocationPlan(read, variant),
    };
  // The costs are the other pages': only the plan is asked this way.
  pages["Relocation, the earliest move"] = relocationPlan(
    read,
    "earliest-move",
  );
  return pages;
}

function relocationCosts(read: Read, variant: string | undefined) {
  const analysis = read(
    "projection.computeRelocationAnalysis",
    variant,
  )?.result;
  return page({
    "Spending now, a year": analysis?.current.annualExpenses,
    "Spending after the move, a year": analysis?.relocation.annualExpenses,
    "Change in yearly spending": analysis?.annualExpenseDelta,
    "Change in monthly spending": analysis?.monthlyExpenseDelta,
    "Left over now": analysis?.current.leftOverRate,
    "Left over after the move": analysis?.relocation.leftOverRate,
    "More nest egg needed": analysis?.additionalNestEggNeeded,
    "Monthly cost of the purchases": analysis?.steadyStateMonthlyFromPurchases,
  });
}

function relocationPlan(read: Read, variant: string | undefined) {
  const plan = read("projection.computeRelocationFiProjection", variant);
  return page({
    "FI target now": plan?.currentFiTarget,
    "FI target after the move": plan?.relocationFiTarget,
    "FI year now": plan?.currentFiYear,
    "FI year after the move": plan?.relocationFiYear,
    "Balance at retirement now": plan?.currentBalanceAtRetirement,
    "Balance at retirement after the move": plan?.relocationBalanceAtRetirement,
    "Balance at retirement, moving when planned":
      plan?.blended?.balanceAtRetirement,
    "The planned move works": plan?.blended
      ? plan.blended.problem === null
      : undefined,
    "Earliest year to move": plan?.earliestRelocateYear,
    "Money needed to move": plan?.recommendedPortfolioToRelocate,
    "Move year": plan?.move?.year,
    "Purchases take from the balance": plan?.purchaseHit,
    "Purchases cost a month": plan?.purchaseMonthlyCost,
    ...table(plan?.projectionRows, (y) => y.year, {
      "By year: balance now": (y) => y.currentBalance,
      "By year: balance after the move": (y) => y.relocationBalance,
      "By year: contribution now": (y) => y.currentContribution,
      "By year: contribution after the move": (y) => y.relocationContribution,
      "By year: spending after the move": (y) => y.relocationExpenses,
      "By year: purchases": (y) => y.largePurchaseImpact,
    }),
    ...table(plan?.blended?.rows, (y) => y.year, {
      "By year, moving when planned: balance": (y) => y.balance,
      "By year, moving when planned: contribution": (y) => y.contribution,
      "By year, moving when planned: spending": (y) => y.expenses,
    }),
  });
}

export function taxOptimizationFigures(read: Read) {
  const bracket = anyShape(
    read("projection.computeRothConversionWhatIf", "optimize")?.result,
  );
  const conversion = anyShape(
    read("projection.computeRothConversionWhatIf", "explicit")?.result,
  );
  const filling = read("projection.computeWithdrawalBracketOptimizer")?.result;
  const claiming = read(
    "projection.computeSocialSecurityClaimingSweep",
  )?.result;
  const years = read("projection.computeTaxProjection")?.rows;
  return page({
    ...table(years, (y) => y.year, {
      "Tax by year": (y) => y.federalTax,
      "Tax added up": (y) => y.cumulativeTax,
      "Effective rate": (y) => y.effectiveTaxRate,
      "Taxable Social Security": (y) => y.taxableSocialSecurity,
      "Medicare surcharge": (y) => y.irmaaSurcharge,
      "Investment income tax": (y) => y.niit,
      "Income from Social Security": (y) => y.income.socialSecurity,
      "Income from Traditional": (y) => y.income.traditionalWithdrawal,
      "Income from Roth": (y) => y.income.rothWithdrawal,
      "Income from other accounts": (y) => y.income.otherWithdrawal,
      "Income from required withdrawals": (y) =>
        y.income.requiredMinimumDistribution,
      "Room under the marketplace limit": (y) => y.acaMagiHeadroom,
    }),
    "Conversion bracket suggested": bracket?.recommendedTarget,
    "Conversion bracket now": bracket?.currentTarget,
    ...table(bracket?.candidates, (c) => c.target, {
      "Conversion bracket: lifetime tax": (c) => c.lifetimeTax,
      "Conversion bracket: value after tax": (c) => c.afterTaxValue,
      "Conversion bracket: Traditional at the end": (c) => c.traditionalEnd,
    }),
    "Conversion you typed: lifetime tax with it": conversion?.lifetimeTaxWith,
    "Conversion you typed: lifetime tax without it":
      conversion?.lifetimeTaxWithout,
    "Conversion you typed: break-even year": conversion?.breakEvenYear,
    ...table(conversion?.perYear, (y) => y.year, {
      "Conversion you typed: converted": (y) => y.conversionAmount,
      "Conversion you typed: tax now": (y) => y.conversionTaxNow,
      "Conversion you typed: required withdrawal": (y) => y.rmdWith,
      "Conversion you typed: Medicare surcharge": (y) => y.irmaaWith,
      "Conversion you typed: value with it": (y) => y.valueWith,
      "Conversion you typed: value without it": (y) => y.valueWithout,
    }),
    "Withdrawal bracket suggested": filling?.recommendedTarget,
    ...table(filling?.candidates, (c) => c.target, {
      "Withdrawal bracket: lifetime tax": (c) => c.lifetimeTax,
      "Withdrawal bracket: value after tax": (c) => c.afterTaxValue,
    }),
    ...table(
      read("projection.computeWithdrawalStrategyComparison")?.strategies,
      (s) => s.label,
      {
        "Withdrawal order: lifetime tax": (s) => s.lifetimeTax,
        "Withdrawal order: value after tax": (s) => s.afterTaxValue,
        "Withdrawal order: left at the end": (s) => s.terminalByTaxType,
        "Withdrawal order: runs out": (s) => s.failureYear,
      },
    ),
    "Claiming age suggested": claiming?.recommendedAge,
    ...table(claiming?.candidates, (c) => c.claimingAge, {
      "Claiming age: benefit": (c) => c.adjustedAnnualBenefit,
      "Claiming age: money at the end": (c) => c.finalNetWorth,
      "Claiming age: runs out": (c) => c.fails,
    }),
  });
}

export function taxBucketFigures(read: Read) {
  const now = read("projection.readings.getTaxBuckets");
  const later = read("projection.readings.getTaxBucketsAtRetirement");
  return page({
    "Open now": now?.household?.accessible,
    "Locked now": now?.household?.locked,
    ...table(now?.buckets, (b) => b.label, {
      "Now: balance": (b) => b.amounts.balance,
      "Now: open": (b) => b.amounts.accessible,
      "Now: locked": (b) => b.amounts.locked,
    }),
    "Open at retirement": later?.household?.nominal.accessible,
    "Locked at retirement": later?.household?.nominal.locked,
    "Open at retirement, today's dollars": later?.household?.today.accessible,
    "Locked at retirement, today's dollars": later?.household?.today.locked,
    ...table(later?.buckets, (b) => b.label, {
      "At retirement: balance": (b) => b.nominal.balance,
      "At retirement: open": (b) => b.nominal.accessible,
      "At retirement: locked": (b) => b.nominal.locked,
      "At retirement, today's dollars: balance": (b) => b.today.balance,
      "At retirement, today's dollars: open": (b) => b.today.accessible,
      "At retirement, today's dollars: locked": (b) => b.today.locked,
    }),
  });
}

const yearOf = (when: "today" | { year: number } | null | undefined) =>
  typeof when === "object" ? when?.year : when;

/** The chat states these. Each is read from the answer the chat gets, so a
 *  reading that drifts from its page's figure shows. */
export function chatFigures(read: Read) {
  const verdict = read("projection.readings.getPlanVerdict");
  const simulated = anyShape(verdict?.simulated);
  const savedVerdict = read("projection.readings.getPlanVerdict", "saved");
  const nestEgg = read("projection.readings.getNestEgg");
  const savedNestEgg = read("projection.readings.getNestEgg", "saved");
  const yearOne = anyShape(read("projection.readings.getWithdrawal")?.yearOne);
  const year = read("projection.readings.getYear")?.views;
  const emergency = read("projection.readings.getEmergencyFund");
  const paycheck = read("projection.readings.getPaycheck");
  const settings = read("projection.readings.getPlanSettings");
  const sooner = read("projection.readings.getPlanWhatIf", "retire-sooner");
  const more = read("projection.readings.getPlanWhatIf", "spend-more");
  const page1 = read("projection.readings.getCoastFire", "page");
  const saved = read("projection.readings.getCoastFire", "saved");
  type ComparedRow = { label: string; later: number | null };
  const compared: { title: string; rows: readonly ComparedRow[] }[] =
    Object.values(read("projection.readings.getYearCompare")?.sections ?? {});
  return page({
    "Plan verdict": verdict?.verdict?.kind,
    "Plan verdict, saved plan": savedVerdict?.verdict?.kind,
    "Survival rate": simulated?.successRate,
    "Nest egg": nestEgg?.atRetirement?.baseline?.today,
    "Nest egg, future dollars": nestEgg?.atRetirement?.baseline?.nominal,
    "Nest egg, simulated": nestEgg?.atRetirement?.simulated?.today.median,
    "Nest egg, saved plan": savedNestEgg?.atRetirement?.baseline?.today,
    "End balance": nestEgg?.atEnd?.baseline?.today,
    "End balance, simulated": nestEgg?.atEnd?.simulated?.today.median,
    "Highest balance": nestEgg?.peak?.today?.balance,
    "First year's withdrawal": yearOne?.today,
    "First year's withdrawal, future dollars": yearOne?.nominal,
    "2040: balance": year?.today.fixedReturnPlan,
    "2040: balance, simulated": year?.today.simulated?.median,
    "2040: example runs": year?.today.simulated?.exampleRuns,
    "2040: withdrawal": year?.today.flows?.withdrawal,
    "2040: Social Security": year?.today.flows?.socialSecurity,
    "2040: required withdrawal": year?.today.flows?.rmd,
    "Coast FIRE verdict, page": page1?.verdict?.kind,
    "Coast FIRE year, page": yearOf(page1?.when),
    "Coast FIRE verdict, saved plan": saved?.verdict?.kind,
    "Coast FIRE year, saved plan": yearOf(saved?.when),
    "Emergency fund months": emergency?.checkup?.months,
    "Retirement money open now": emergency?.retirement?.accessibleNow,
    "Budget total": read("projection.readings.getBudget")?.result?.totalMonthly,
    "Take-home a check": by(
      paycheck?.people,
      (p) => p.person.name,
      (p) => p.paycheck?.netPay,
    ),
    "Federal tax": paycheck?.householdTax?.federalTax,
    "First-year rate": settings?.fixed?.firstYearRate,
    "Simulated growth": settings?.simulation?.blendedReturn,
    "Simulated swings": settings?.simulation?.blendedVolatility,
    "Retiring two years sooner: nest egg":
      sooner?.scenario?.atRetirement?.fixed?.today,
    "Retiring two years sooner: end balance":
      sooner?.scenario?.atEnd?.fixed?.today,
    "Spending $1,000 more a month: end balance":
      more?.scenario?.atEnd?.fixed?.today,
    "Net worth by year": by(
      read("projection.readings.getNetWorthHistory")?.years,
      (y) => y.year,
      (y) => y.netWorth,
    ),
    ...table(compared, (section) => section.title, {
      "The year so far": (section) =>
        by(
          section.rows,
          (row) => row.label,
          (row) => row.later,
        ),
    }),
    ...table(
      read("projection.readings.getStrategyComparison")?.rows,
      (row) => row.label,
      {
        "Strategy: survival": (row) => row.successRate,
        "Strategy: average spending, today's dollars": (row) =>
          row.today?.avgSpending,
        "Strategy: first-year spending, today's dollars": (row) =>
          row.today?.year1Spending,
        "Strategy: first-year withdrawal, today's dollars": (row) =>
          row.today?.year1Withdrawal,
        "Strategy: average withdrawal, today's dollars": (row) =>
          row.today?.avgWithdrawal,
        "Strategy: smallest withdrawal, today's dollars": (row) =>
          row.today?.minWithdrawal,
        "Strategy: largest withdrawal, today's dollars": (row) =>
          row.today?.maxWithdrawal,
        "Strategy: left at the end, today's dollars": (row) =>
          row.today?.legacy,
      },
    ),
    "Stress test: nest egg": by(
      read("projection.readings.getStressTest")?.rows,
      (row) => row.label,
      (row) => row.nestEggToday,
    ),
  });
}
