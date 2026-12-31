/** The year-end history rows (one per year, finalized or live) and their cache. */
import { sharedBuilds } from "@/server/services/shared-builds";
import { asc } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { toNumber } from "@/lib/utils/numbers";
import { getAllPeople } from "@/server/data/people";
import { readsOf } from "@/server/data/request-scope";
import { getHome } from "@/server/data/homes";
import { getExtraPayments, getMortgageLoans } from "@/server/data/mortgages";
import { getHomeImprovements } from "@/server/data/home-improvements";
import { loadYearEndTaxSplits } from "@/server/services/net-worth/year-end-snapshots";
import {
  calendarYear,
  parseLocalDateOnly,
  localMidnight,
  payCalendarDay,
} from "@/lib/utils/date";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { computeHomeImpCumulative } from "@/lib/pure/net-worth/historical";
import { applySalaryProfileRow } from "@/lib/pure/household/compensation";
import { fetchSalaryProfile } from "@/server/data/salaries";
import { loadPlanHousehold } from "@/server/services/profiles/plan-household";
import { salaryProfileNotes } from "@/server/services/profiles/salary-profile-notes";
import { salaryProblems } from "@/server/services/stored-values/profile-problems";
import { refuseStoredProblems } from "@/server/services/stored-values/refusal";
import { loadYearGross } from "@/server/services/net-worth/year-gross-income";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { getEffectiveOtherAssets } from "@/server/services/net-worth/other-assets";
import type { BudgetTargeting } from "@/server/services/budget/annual-expenses";
import { loadFiBasis } from "@/server/services/net-worth/fi-basis";
import { fiFigures } from "@/lib/pure/net-worth/fi-basis";
import { netWorthOf } from "@/lib/pure/net-worth/net-worth";
import {
  computeMortgageBalance,
  leftOutMortgageNotes,
} from "@/lib/pure/debts/mortgage-balance";
import { homeMarketValue } from "@/lib/pure/net-worth/home-value";
import {
  householdPaySoFar,
  paidShareOfYear,
} from "@/lib/pure/net-worth/pay-so-far";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
} from "@/lib/config/display-labels";
import { sumAccounts, computeReturn } from "@/lib/pure/investments/returns";
import { recordedThrough } from "@/lib/pure/investments/recorded-through";
import { isTypedInto } from "@/lib/pure/investments/year-records";
import { listClosedYears } from "@/server/data/performance-rows";
import { loadPerformanceTotals } from "@/server/services/performance/totals";
import { isDiscountBasisEmployerContribution } from "@/lib/config/account-types";
import { getEffectiveOtherLiabilities } from "@/server/services/debts/other-liabilities";
import type { Db } from "@/lib/db";
import { getLatestSnapshot } from "@/server/data/snapshots";
import { findStoredStamp } from "@/lib/db/stored-setting";
import {
  homeFiguresByYear,
  mortgageBalanceByYearFrom,
  portfolioSummary,
  storedYearEndRows,
  yearEndPerformance,
  yearEndPerformanceSummary,
  type CategoryPerformance,
  type PerfSummary,
  type YearEndRow,
} from "@/lib/pure/net-worth/year-end-rows";
import { portfolioByTaxLocationFrom } from "@/lib/pure/net-worth/tax-location";
import { applyRecordedFiTargets } from "@/lib/pure/net-worth/recorded-fi-target";
import { yearEndWealthMetrics } from "@/lib/pure/net-worth/year-end-metrics";
import { activeProfileId } from "@/server/data/active-profile";

type YearEndHistoryTargeting = BudgetTargeting;
type YearEndBuild = Awaited<ReturnType<typeof computeYearEndHistory>>;
// One page load's calls share a build: kept 5 s, dropped by any write.
const yearEndBuilds = sharedBuilds<YearEndBuild>(5_000);

function yearEndCacheKey(
  asOfDate: Date,
  targeting: YearEndHistoryTargeting | undefined,
) {
  return JSON.stringify([
    calendarDateOf(asOfDate),
    targeting?.budgetProfileId ?? null,
    targeting?.budgetColumn ?? null,
  ]);
}

/** The rows: finalized net_worth_annual overlaid with the closed years' Performance totals, plus
 *  a live row for an unfinalized year; and today's FI figures, from the rows' own FI basis. */
export function buildYearEnd(
  db: Db,
  asOfDate: Date,
  targeting?: YearEndHistoryTargeting,
): Promise<YearEndBuild> {
  return yearEndBuilds.share(db, yearEndCacheKey(asOfDate, targeting), () =>
    computeYearEndHistory(db, asOfDate, targeting),
  );
}

export function buildYearEndHistory(
  db: Db,
  asOfDate: Date,
  targeting?: YearEndHistoryTargeting,
): Promise<YearEndRow[]> {
  return buildYearEnd(db, asOfDate, targeting).then((b) => b.rows);
}

async function computeYearEndHistory(
  db: Db,
  asOfDate: Date,
  targeting?: YearEndHistoryTargeting,
) {
  const reads = { db, ...readsOf(db) }; // shared with this year's gross
  const [
    nwRows,
    perfAccounts,
    accountPerfRows,
    totals,
    closedYears,
    home,
    mortgageLoans,
    extraPayments,
    settings,
    snapshotData,
    propTaxRows,
    people,
    homeImprovementItems,
    planHousehold,
  ] = await Promise.all([
    db
      .select()
      .from(schema.netWorthAnnual)
      .orderBy(asc(schema.netWorthAnnual.yearEndDate)),
    db
      .select()
      .from(schema.performanceAccounts)
      .orderBy(asc(schema.performanceAccounts.id)),
    db
      .select()
      .from(schema.accountPerformance)
      .orderBy(asc(schema.accountPerformance.id)),
    loadPerformanceTotals(db),
    listClosedYears(db),
    getHome(db),
    getMortgageLoans(db),
    getExtraPayments(db),
    db.select().from(schema.appSettings).orderBy(asc(schema.appSettings.key)),
    getLatestSnapshot(db),
    db
      .select()
      .from(schema.propertyTaxes)
      .orderBy(asc(schema.propertyTaxes.id)),
    reads.load(getAllPeople),
    getHomeImprovements(db),
    loadPlanHousehold(reads, asOfDate),
  ]);
  const fiBasis = await loadFiBasis(db, asOfDate, targeting);

  // This year's pay is the active Salary Profile's, whatever profile a page shows.
  const salaryProfileId = await activeProfileId(db, "salary");
  const salaryProfile = await fetchSalaryProfile(db, salaryProfileId);
  const salaryProfileActiveMap = applySalaryProfileRow(salaryProfile);
  let payNotes: string[] = [];
  let gross: Awaited<ReturnType<typeof loadYearGross>> | null = null;
  const currentYear = asOfDate.getFullYear();

  // Cumulative home improvements by year from the items (the stored column is per-year).
  const { homeImprovementsCumulativeByYear, propTaxByYear } = homeFiguresByYear(
    homeImprovementItems,
    nwRows,
    propTaxRows,
  );

  const perfAccountMap = new Map(perfAccounts.map((pa) => [pa.id, pa]));

  function resolveHistoryMaster(account: {
    id: number;
    performanceAccountId: number | null;
    institution: string;
    accountLabel: string;
  }): (typeof perfAccounts)[number] {
    if (account.performanceAccountId == null)
      throw new Error(
        `account_performance.id=${account.id} (${account.institution}:${account.accountLabel}) has null performanceAccountId`,
      );
    const master = perfAccountMap.get(account.performanceAccountId);
    if (!master)
      throw new Error(
        `account_performance.id=${account.id} references missing performance_account.id=${account.performanceAccountId}`,
      );
    return master;
  }

  // Employer money that is a purchase-price discount (e.g. ESPP), not a cash match.
  function sumDiscountEmployerByCategory(
    rows: typeof accountPerfRows,
  ): Map<string, number> {
    const sums = new Map<string, number>();
    for (const account of rows) {
      const master = resolveHistoryMaster(account);
      if (
        !isDiscountBasisEmployerContribution(master.accountType, master.subType)
      )
        continue;
      const category = accountTypeToPerformanceCategory(master.accountType);
      sums.set(
        category,
        (sums.get(category) ?? 0) + toNumber(account.employerContributions),
      );
    }
    return sums;
  }

  const closedTotals = totals.rows.filter((r) => closedYears.has(r.year));
  // Each year's account ending balances by account type, finalized or not.
  const {
    perfPortfolioByYear,
    allPerfAccountYears,
    perfByAccountByYear,
    perfByCategoryByYear,
  } = yearEndPerformance(accountPerfRows, closedTotals, resolveHistoryMaster);

  // Each year's employerMatchDiscount comes from its account rows. It joins existing categories
  // only: a new partial CategoryPerformance would yield NaN downstream.
  for (const [year, yearMap] of perfByCategoryByYear.entries()) {
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    const discountSums = sumDiscountEmployerByCategory(yearAccounts);
    for (const [category, discountAmount] of discountSums.entries()) {
      const existing = yearMap[category];
      if (!existing) continue;
      existing.employerMatchDiscount = discountAmount;
    }
  }

  const { perfByParentCategoryByYear, perfSummaryByYear } =
    yearEndPerformanceSummary(
      accountPerfRows,
      closedTotals,
      allPerfAccountYears,
      resolveHistoryMaster,
    );

  // Each year's mortgage balance: the loan's amortization, else the stored row's.
  const { mortgageBalanceByYear } = mortgageBalanceByYearFrom(
    mortgageLoans,
    nwRows,
    extraPayments,
    asOfDate,
  );

  const stored = {
    perfPortfolioByYear,
    perfSummaryByYear,
    mortgageBalanceByYear,
    homeImprovementsCumulativeByYear,
    propTaxByYear,
    perfByAccountByYear,
    perfByCategoryByYear,
    perfByParentCategoryByYear,
    taxSplitByYear: await loadYearEndTaxSplits(
      db,
      new Set(nwRows.map((r) => calendarYear(r.yearEndDate))),
    ),
  };
  const { history } = storedYearEndRows({ nwRows, ...stored });

  // Today's live row, when the year isn't finalized. With no snapshot it is absent, not $0.
  if (snapshotData && !history.some((h) => h.year === currentYear)) {
    const portfolioTotal = snapshotData.total;
    const portfolioByType: Record<string, number> = {};
    for (const a of snapshotData.accounts) {
      portfolioByType[a.accountType] =
        (portfolioByType[a.accountType] ?? 0) + a.amount;
    }

    const perfStamp = findStoredStamp(settings, "performance_last_updated");
    const { cash, cashEntered } = await getEffectiveCash(db, settings);
    // Typed figure, debts list and mapped cards; a finalized year stores its own.
    const otherLiabilities = (
      await getEffectiveOtherLiabilities(db, { asOf: asOfDate })
    ).total;
    const mortgageBalance = computeMortgageBalance(
      mortgageLoans,
      extraPayments,
      asOfDate,
    );

    refuseStoredProblems(await salaryProblems(db, salaryProfile));
    gross = await loadYearGross(reads, salaryProfileActiveMap, asOfDate);
    const payDay = payCalendarDay(asOfDate);
    // The yearly comparison prorates recorded flows, so it runs to the day they were recorded.
    const recordedDay = recordedThrough(
      perfStamp ? payCalendarDay(new Date(perfStamp)) : null,
      payDay,
    );
    payNotes = salaryProfileNotes(salaryProfile, gross.unpaid);

    const balances = {
      portfolioTotal,
      cash,
      houseValue: homeMarketValue(home),
      otherAssets: await getEffectiveOtherAssets(db, settings, asOfDate),
      mortgageBalance,
      otherLiabilities,
    };
    const netWorth = netWorthOf(balances);

    const currentYearAccountPerf = accountPerfRows.filter(
      (a) => a.year === currentYear,
    );
    const currentPortfolioRow = totals.rows.find(
      (r) => r.year === currentYear && r.category === PERF_CATEGORY_ALL,
    );
    let perfSummary: PerfSummary | null = null;

    // Until someone types into the year, its $0 money in and gain are missing.
    if (currentYearAccountPerf.some(isTypedInto)) {
      const sums = sumAccounts(currentYearAccountPerf);
      perfSummary = {
        beginningBalance: sums.beginBal,
        contributions: sums.contribs,
        employerMatch: sums.employer,
        gainLoss: sums.gainLoss,
        // Use snapshot total (most current) instead of stale performance ending balance
        endingBalance: portfolioTotal,
        returnPct: computeReturn(
          sums.beginBal,
          sums.contribs,
          sums.gainLoss,
          sums.distributions,
          sums.fees,
          sums.rollovers,
        ),
      };
    } else if (currentYearAccountPerf.length === 0 && currentPortfolioRow) {
      perfSummary = portfolioSummary(currentPortfolioRow);
    }

    history.push({
      year: currentYear,
      // The local calendar day: UTC's can be tomorrow, and on Dec 31 next year.
      yearEndDate: calendarDateOf(asOfDate),
      isCurrent: true,
      netWorth,
      ...balances,
      cashEntered,
      portfolioByType,
      homeImprovements: computeHomeImpCumulative(
        homeImprovementItems,
        currentYear,
      ),
      grossIncome: gross.grossIncome,
      combinedAgi: null,
      ssaEarnings: null,
      effectiveTaxRate: null,
      taxesPaid: null,
      propertyTaxes: null,
      perfBeginningBalance: perfSummary?.beginningBalance ?? null,
      perfContributions: perfSummary?.contributions ?? null,
      perfEmployerMatch: perfSummary?.employerMatch ?? null,
      perfGainLoss: perfSummary?.gainLoss ?? null,
      perfEndingBalance: perfSummary?.endingBalance ?? null,
      perfReturnPct: perfSummary?.returnPct ?? null,
      perfByAccount:
        (perfSummary && perfByAccountByYear.get(currentYear)) ?? [],
      perfLastUpdated: perfStamp ?? null,
      snapshotDate: snapshotData.snapshot.snapshotDate,
      // Local calendar days, so a same-day snapshot is 0 days old all day.
      snapshotAgeDays: Math.round(
        (localMidnight(asOfDate).getTime() -
          parseLocalDateOnly(snapshotData.snapshot.snapshotDate).getTime()) /
          86_400_000,
      ),
      performanceByCategory: (() => {
        const preComputed = perfByCategoryByYear.get(currentYear);
        if (preComputed && Object.keys(preComputed).length > 0)
          return preComputed;
        // No account rows, no finalized category: the snapshot's balances by type alone.
        const catMap: Record<string, CategoryPerformance> = {};
        for (const [accountType, amount] of Object.entries(portfolioByType)) {
          const category = accountTypeToPerformanceCategory(accountType);
          const existing = catMap[category] ?? {
            endingBalance: 0,
            contributions: 0,
            employerMatch: 0,
            gainLoss: 0,
            distributions: 0,
            employerMatchDiscount: 0,
          };
          existing.endingBalance += amount;
          catMap[category] = existing;
        }
        return catMap;
      })(),
      performanceByParentCategory:
        perfByParentCategoryByYear.get(currentYear) ?? {},
      portfolioByTaxLocation: portfolioByTaxLocationFrom(snapshotData.accounts),
      ytdRatio: paidShareOfYear(gross.perPerson, recordedDay),
      paySoFar: householdPaySoFar(gross.perPerson, payDay),
      // Placeholders — computed in final pass
      wealthScoreMarket: 0,
      wealthScoreCostBasis: 0,
      vsIncomeEarned: { market: null, costBasis: null, years: 0, needed: [] },
      fiProgress: null,
      fiTarget: null,
      fiTargetNotRecorded: false,
      netWorthMarket: netWorth,
      netWorthCostBasis: netWorth, // overwritten in final pass
      houseValueCostBasis: 0, // overwritten in final pass
      averageAge: 0,
      effectiveIncome: 0,
      annualExpenses: 0,
      fiRate: 0,
      fiRateIsDefault: false,
    });
  }

  yearEndWealthMetrics(history, planHousehold.people, home, fiBasis);
  const fiCovers = applyRecordedFiTargets(history, nwRows, currentYear);
  return {
    rows: history,
    fi: fiFigures(fiBasis),
    /** Each loan the calculated mortgage balances leave out. */
    notes: leftOutMortgageNotes(mortgageLoans),
    /** Each job whose pay the live row's gross income leaves out. */
    payNotes,
    /** What the rows were built from (`withYearJustEnded` and Compare Years read it). */
    inputs: {
      stored,
      totals: totals.rows,
      closedYears,
      settings,
      people,
      planPeople: planHousehold.people,
      gross, // the live row's; null with no live row
      home,
      mortgageLoans,
      extraPayments,
      fiBasis,
      fiCovers,
    },
  };
}
