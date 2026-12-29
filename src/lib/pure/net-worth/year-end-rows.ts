import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { calendarYear } from "@/lib/utils/date";
import { netWorthOf } from "./net-worth";
import { storedPortfolioByType } from "./year-end-columns";
import { computeHomeImpCumulative } from "./historical";
import { computeMortgageBalance } from "@/lib/pure/debts/mortgage-balance";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
} from "@/lib/config/display-labels";
import type { isRetirementParent } from "@/lib/config/account-types";
import {
  sumAccounts,
  computeReturn,
  type AccountLike,
} from "@/lib/pure/investments/returns";
import {
  storedOrComputedReturn,
  type StoredYearReturn,
} from "@/lib/pure/investments/annual-rollups";

/** Per-category performance breakdown (contributions, gains, distributions). */
export type CategoryPerformance = {
  endingBalance: number;
  contributions: number;
  employerMatch: number;
  gainLoss: number;
  distributions: number;
  /** Portion of employerMatch that is a purchase-price discount (e.g. ESPP),
   *  not real cash — see isDiscountBasisEmployerContribution(). 0 when no
   *  discount-kind account contributes to this category/year. */
  employerMatchDiscount: number;
};

/** Tax-type distribution within a parent category. */
export type TaxLocationBreakdown = {
  retirement: Record<string, number>; // taxType → amount
  portfolio: Record<string, number>; // taxType → amount
};

/** Unified year-end row returned by buildYearEndHistory. */
export type YearEndRow = {
  year: number;
  yearEndDate: string;
  isCurrent: boolean;
  netWorth: number;
  // Portfolio (from annual_performance when finalized, otherwise net_worth_annual or live snapshot)
  portfolioTotal: number;
  portfolioByType: Record<string, number>; // keyed by accountType ('401k', '403b', 'ira', 'hsa', 'brokerage')
  // Non-portfolio assets
  cash: number;
  /** False in an open year with no cash figure at all; a closed year's was reviewed. */
  cashEntered: boolean;
  houseValue: number;
  otherAssets: number;
  homeImprovements: number;
  mortgageBalance: number;
  otherLiabilities: number;
  // Income & tax (a null figure isn't known)
  grossIncome: number | null;
  /** Gross income through the row's day: the current year's through today (householdPaySoFar). */
  paySoFar: number | null;
  combinedAgi: number | null;
  ssaEarnings: number | null;
  effectiveTaxRate: number | null;
  taxesPaid: number | null;
  propertyTaxes: number | null;
  // Performance summary (from annual_performance — Portfolio category)
  perfBeginningBalance: number | null;
  perfContributions: number | null;
  perfEmployerMatch: number | null;
  perfGainLoss: number | null;
  perfEndingBalance: number | null;
  perfReturnPct: number | null;
  /** Per-account performance breakdown (from account_performance table). */
  perfByAccount: {
    label: string;
    accountType: string;
    beginningBalance: number;
    contributions: number;
    employerMatch: number;
    gainLoss: number;
    endingBalance: number;
  }[];
  /** When performance data was last synced (ISO string). Set for current year to explain
   *  why End Bal (from snapshot) may differ from Beg + Contribs + Gain/Loss. */
  perfLastUpdated: string | null;
  /** Snapshot date used for End Bal on current year (ISO string). */
  snapshotDate: string | null;
  /** How many days old the snapshot is (current-year row only). Null for prior years. */
  snapshotAgeDays: number | null;
  /** Performance breakdown by display category (keys from accountTypeToPerformanceCategory). */
  performanceByCategory: Record<string, CategoryPerformance>;
  /** Portfolio by parentCategory × taxType: the snapshot's, else (prior years) from portfolioByType. */
  portfolioByTaxLocation: TaxLocationBreakdown | null;
  /** Performance by parentCategory (Retirement / Portfolio), from account_performance rows. */
  performanceByParentCategory: Record<string, CategoryPerformance>;
  /** Share of the year's checks paid by the last Performance update (1 for finalized years):
   *  prorates the recorded flows year over year. Null for the year in progress with no job's pay
   *  (`paidShareOfYear`). */
  ytdRatio: number | null;
  // Computed wealth metrics (single computation path — all consumers read these)
  /** Net worth / lifetime earnings (savings efficiency %): market value, cost basis. */
  wealthScoreMarket: number | null;
  wealthScoreCostBasis: number | null;
  /** Money Guy's enhanced Millionaire Next Door score: market value, cost basis. */
  aawScoreMarket: number | null;
  aawScoreCostBasis: number | null;
  /** The years whose unknown income leaves each score null; absent when neither is. */
  scoreIncomeNeeded?: { wealth: number[]; aaw: number[] };
  /** (portfolioTotal + cash) / fiTarget; null with no target. */
  fiProgress: number | null;
  /** computeFiTarget's; null when Social Security covers the Retirement budget.
   *  A finalized year reads the target it recorded (applyRecordedFiTargets). */
  fiTarget: number | null;
  /** A finalized year with no recorded target: fiTarget is today's. */
  fiTargetNotRecorded: boolean;
  /** Market-value net worth (home at estimated value). */
  netWorthMarket: number;
  /** Cost-basis net worth (home at purchase + improvements). */
  netWorthCostBasis: number;
  /** Home value at cost basis (purchase price + cumulative improvements). */
  houseValueCostBasis: number;
  // Inputs used for computed metrics (for display / debugging)
  /** Average age across all household members for this year. */
  averageAge: number;
  /** Gross pretax income (AGI where gross wasn't recorded), optionally 3yr averaged; null: unknown. */
  effectiveIncome: number | null;
  /** Cumulative gross income (AGI where gross wasn't recorded) through this year; null: unknown. */
  lifetimeEarnings: number | null;
  /** Annual expenses from budget. */
  annualExpenses: number;
  /** The active Retirement Profile's FI rate. */
  fiRate: number;
  /** True when fiRate is the default 4% (no FI rate stored on the profile). */
  fiRateIsDefault: boolean;
};

export function homeFiguresByYear(
  homeImprovementItems: { year: number; cost: string }[],
  nwRows: { yearEndDate: string }[],
  propTaxRows: { year: number; taxAmount: string }[],
) {
  const years = new Set([
    ...homeImprovementItems.map((i) => i.year),
    ...nwRows.map((r) => calendarYear(r.yearEndDate)),
  ]);
  const homeImprovementsCumulativeByYear = new Map(
    [...years]
      .sort((a, b) => a - b)
      .map(
        (y) => [y, computeHomeImpCumulative(homeImprovementItems, y)] as const,
      ),
  );

  const propTaxByYear = new Map(
    propTaxRows.map((pt) => [pt.year, toNumber(pt.taxAmount)] as const),
  );
  return { homeImprovementsCumulativeByYear, propTaxByYear };
}

export function yearEndPerformance(
  accountPerfRows: (AccountLike & {
    id: number;
    year: number;
    institution: string;
    accountLabel: string;
    performanceAccountId: number | null;
  })[],
  annualPerfRows: (StoredYearReturn & {
    year: number;
    category: ReturnType<typeof accountTypeToPerformanceCategory>;
    isFinalized: boolean;
    employerContributions: string;
    endingBalance: string;
  })[],
  resolveHistoryMaster: (account: {
    id: number;
    performanceAccountId: number | null;
    institution: string;
    accountLabel: string;
  }) => {
    accountType: NonNullable<
      Parameters<typeof accountTypeToPerformanceCategory>[0]
    >;
    parentCategory: NonNullable<Parameters<typeof isRetirementParent>[0]>;
  },
) {
  const perfPortfolioByYear = new Map<
    number,
    { portfolioTotal: number; byType: Record<string, number> }
  >();
  const allPerfAccountYears = new Set(accountPerfRows.map((a) => a.year));
  for (const year of Array.from(allPerfAccountYears)) {
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    let portfolioTotal = 0;
    const byType: Record<string, number> = {};
    for (const account of yearAccounts) {
      const endBalance = toNumber(account.endingBalance);
      const master = resolveHistoryMaster(account);
      portfolioTotal += endBalance;
      byType[master.accountType] =
        (byType[master.accountType] ?? 0) + endBalance;
    }
    perfPortfolioByYear.set(year, { portfolioTotal, byType });
  }

  const perfByAccountByYear = new Map<number, YearEndRow["perfByAccount"]>();
  for (const year of Array.from(allPerfAccountYears)) {
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    const accounts: YearEndRow["perfByAccount"] = yearAccounts.map(
      (account) => ({
        label: `${account.institution} — ${account.accountLabel.replace(` (${account.institution})`, "")}`,
        accountType: resolveHistoryMaster(account).accountType,
        beginningBalance: toNumber(account.beginningBalance),
        contributions: toNumber(account.totalContributions),
        employerMatch: toNumber(account.employerContributions),
        gainLoss: toNumber(account.yearlyGainLoss),
        endingBalance: toNumber(account.endingBalance),
      }),
    );
    perfByAccountByYear.set(year, accounts);
  }

  // Each year's display categories, each its finalized annual row, else its account rows summed.
  const perfByCategoryByYear = new Map<
    number,
    Record<string, CategoryPerformance>
  >();
  // 1. Populate from finalized annual_performance rows (non-Portfolio categories)
  for (const row of annualPerfRows) {
    if (!row.isFinalized || row.category === PERF_CATEGORY_ALL) continue;
    const yearMap = perfByCategoryByYear.get(row.year) ?? {};
    yearMap[row.category] = {
      endingBalance: toNumber(row.endingBalance),
      contributions: toNumber(row.totalContributions),
      employerMatch: toNumber(row.employerContributions),
      gainLoss: toNumber(row.yearlyGainLoss),
      distributions: toNumber(row.distributions),
      employerMatchDiscount: 0, // backfilled by buildYearEndHistory's step 3
    };
    perfByCategoryByYear.set(row.year, yearMap);
  }

  // 2. Sum account_performance for each category with no finalized annual row
  for (const year of Array.from(allPerfAccountYears)) {
    const finalized = perfByCategoryByYear.get(year) ?? {};
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    const yearMap = { ...finalized };
    for (const account of yearAccounts) {
      const master = resolveHistoryMaster(account);
      const category = accountTypeToPerformanceCategory(master.accountType);
      if (finalized[category]) continue;
      const existing = yearMap[category] ?? {
        endingBalance: 0,
        contributions: 0,
        employerMatch: 0,
        gainLoss: 0,
        distributions: 0,
        employerMatchDiscount: 0, // backfilled by buildYearEndHistory's step 3
      };
      existing.endingBalance += toNumber(account.endingBalance);
      existing.contributions += toNumber(account.totalContributions);
      existing.employerMatch += toNumber(account.employerContributions);
      existing.gainLoss += toNumber(account.yearlyGainLoss);
      existing.distributions += toNumber(account.distributions);
      yearMap[category] = existing;
    }
    perfByCategoryByYear.set(year, yearMap);
  }
  return {
    perfPortfolioByYear,
    allPerfAccountYears,
    perfByAccountByYear,
    perfByCategoryByYear,
  };
}

export type PerfSummary = {
  beginningBalance: number;
  contributions: number;
  employerMatch: number;
  gainLoss: number;
  endingBalance: number;
  returnPct: number | null;
};

export function yearEndPerformanceSummary(
  accountPerfRows: Parameters<typeof yearEndPerformance>[0],
  annualPerfRows: Parameters<typeof yearEndPerformance>[1],
  allPerfAccountYears: Set<number>,
  resolveHistoryMaster: Parameters<typeof yearEndPerformance>[2],
) {
  const perfByParentCategoryByYear = new Map<
    number,
    Record<string, CategoryPerformance>
  >();
  for (const year of Array.from(allPerfAccountYears)) {
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    const yearMap: Record<string, CategoryPerformance> = {};
    for (const account of yearAccounts) {
      const master = resolveHistoryMaster(account);
      const parentCategory = master.parentCategory;
      const existing = yearMap[parentCategory] ?? {
        endingBalance: 0,
        contributions: 0,
        employerMatch: 0,
        gainLoss: 0,
        distributions: 0,
        // Type symmetry only — nothing currently reads a parent-category
        // employerMatchDiscount (the Trends table's cashBasisAccessor only
        // sits on per-category rows), so this isn't backfilled.
        employerMatchDiscount: 0,
      };
      existing.endingBalance += toNumber(account.endingBalance);
      existing.contributions += toNumber(account.totalContributions);
      existing.employerMatch += toNumber(account.employerContributions);
      existing.gainLoss += toNumber(account.yearlyGainLoss);
      existing.distributions += toNumber(account.distributions);
      yearMap[parentCategory] = existing;
    }
    perfByParentCategoryByYear.set(year, yearMap);
  }

  // Each year's summary: the finalized Portfolio row, else the account rows'.
  const perfSummaryByYear = new Map<number, PerfSummary>();
  // 1. Finalized Portfolio annual rows (authoritative)
  for (const row of annualPerfRows) {
    if (!row.isFinalized || row.category !== PERF_CATEGORY_ALL) continue;
    perfSummaryByYear.set(row.year, {
      beginningBalance: toNumber(row.beginningBalance),
      contributions: toNumber(row.totalContributions),
      employerMatch: toNumber(row.employerContributions),
      gainLoss: toNumber(row.yearlyGainLoss),
      endingBalance: toNumber(row.endingBalance),
      returnPct: storedOrComputedReturn(row),
    });
  }

  // 2. For years with account_performance data but no finalized Portfolio annual row,
  // compute summary from account data (mirrors performance page getSummary logic)
  for (const year of Array.from(allPerfAccountYears)) {
    if (perfSummaryByYear.has(year)) continue; // already have finalized data
    const yearAccounts = accountPerfRows.filter((a) => a.year === year);
    if (yearAccounts.length === 0) continue;
    const sums = sumAccounts(yearAccounts);
    perfSummaryByYear.set(year, {
      beginningBalance: sums.beginBal,
      contributions: sums.contribs,
      employerMatch: sums.employer,
      gainLoss: sums.gainLoss,
      endingBalance: sums.endBal,
      returnPct: computeReturn(
        sums.beginBal,
        sums.contribs,
        sums.gainLoss,
        sums.distributions,
        sums.fees,
        sums.rollovers,
      ),
    });
  }
  return { perfByParentCategoryByYear, perfSummaryByYear };
}

export function mortgageBalanceByYearFrom(
  mortgageLoans: (Parameters<typeof computeMortgageBalance>[0][number] & {
    firstPaymentDate: string;
  })[],
  nwRows: { yearEndDate: string }[],
  extraPayments: Parameters<typeof computeMortgageBalance>[1],
  asOfDate: Date,
) {
  const earliestLoanYear =
    mortgageLoans.length > 0
      ? Math.min(...mortgageLoans.map((l) => calendarYear(l.firstPaymentDate)))
      : Infinity;
  const mortgageBalanceByYear = new Map<number, number>();
  for (const r of nwRows) {
    const year = calendarYear(r.yearEndDate);
    if (mortgageLoans.length > 0 && year >= earliestLoanYear) {
      const yearEnd = new Date(year, 11, 31); // Dec 31
      mortgageBalanceByYear.set(
        year,
        computeMortgageBalance(mortgageLoans, extraPayments, yearEnd, asOfDate),
      );
    }
  }
  return { mortgageBalanceByYear };
}

export function storedYearEndRows({
  nwRows,
  perfPortfolioByYear,
  perfSummaryByYear,
  mortgageBalanceByYear,
  homeImprovementsCumulativeByYear,
  propTaxByYear,
  perfByAccountByYear,
  perfByCategoryByYear,
  perfByParentCategoryByYear,
}: {
  nwRows: {
    yearEndDate: string;
    portfolioTotal: string | null;
    retirementTotal: string | null;
    hsa: string | null;
    ltBrokerage: string | null;
    espp: string | null;
    rBrokerage: string | null;
    cash: string | null;
    houseValue: string | null;
    otherAssets: string | null;
    mortgageBalance: string | null;
    otherLiabilities: string | null;
    grossIncome: string | null;
    combinedAgi: string | null;
    ssaEarnings: string | null;
    effectiveTaxRate: string | null;
    taxesPaid: string | null;
    propertyTaxes: string | null;
    portfolioByTaxLocation: unknown;
  }[];
} & Pick<
  ReturnType<typeof yearEndPerformance>,
  "perfPortfolioByYear" | "perfByAccountByYear" | "perfByCategoryByYear"
> &
  ReturnType<typeof yearEndPerformanceSummary> &
  ReturnType<typeof homeFiguresByYear> &
  ReturnType<typeof mortgageBalanceByYearFrom>) {
  const history: YearEndRow[] = nwRows.map((r) => {
    const year = calendarYear(r.yearEndDate);
    const perf = perfPortfolioByYear.get(year);
    const perfSummary = perfSummaryByYear.get(year);

    // Portfolio fields: prefer finalized performance data over stored net_worth_annual
    const balances = {
      portfolioTotal: perf?.portfolioTotal ?? toNumber(r.portfolioTotal),
      // Non-portfolio fields always from net_worth_annual
      cash: toNumber(r.cash),
      houseValue: toNumber(r.houseValue),
      otherAssets: toNumber(r.otherAssets),
      // The loan's amortization where it covers the year, else the stored balance.
      mortgageBalance:
        mortgageBalanceByYear.get(year) ?? toNumber(r.mortgageBalance),
      otherLiabilities: toNumber(r.otherLiabilities),
    };
    const netWorth = netWorthOf(balances);

    return {
      year,
      yearEndDate: r.yearEndDate,
      isCurrent: false,
      netWorth,
      ...balances,
      cashEntered: true,
      // Portfolio breakdown by accountType: prefer perf data, else the stored columns
      portfolioByType: perf?.byType ?? storedPortfolioByType(r),
      homeImprovements: homeImprovementsCumulativeByYear.get(year) ?? 0,
      grossIncome: toNumberOrNull(r.grossIncome),
      paySoFar: toNumberOrNull(r.grossIncome),
      // The column can't be null: a close stores 0 until someone types the year's AGI.
      combinedAgi: toNumber(r.combinedAgi) || null,
      ssaEarnings: r.ssaEarnings ? toNumber(r.ssaEarnings) : null,
      effectiveTaxRate: r.effectiveTaxRate
        ? toNumber(r.effectiveTaxRate)
        : null,
      taxesPaid: r.taxesPaid ? toNumber(r.taxesPaid) : null,
      propertyTaxes:
        propTaxByYear.get(year) ??
        (r.propertyTaxes ? toNumber(r.propertyTaxes) : null),
      perfBeginningBalance: perfSummary?.beginningBalance ?? null,
      perfContributions: perfSummary?.contributions ?? null,
      perfEmployerMatch: perfSummary?.employerMatch ?? null,
      perfGainLoss: perfSummary?.gainLoss ?? null,
      perfEndingBalance: perfSummary?.endingBalance ?? null,
      perfReturnPct: perfSummary?.returnPct ?? null,
      perfByAccount: perfByAccountByYear.get(year) ?? [],
      perfLastUpdated: null,
      snapshotDate: null,
      snapshotAgeDays: null,
      performanceByCategory: perfByCategoryByYear.get(year) ?? {},
      performanceByParentCategory: perfByParentCategoryByYear.get(year) ?? {},
      portfolioByTaxLocation: r.portfolioByTaxLocation as TaxLocationBreakdown,
      ytdRatio: 1, // finalized year — full year
      // Placeholders — set by yearEndWealthMetrics once all rows are built
      wealthScoreMarket: 0,
      wealthScoreCostBasis: 0,
      aawScoreMarket: 0,
      aawScoreCostBasis: 0,
      fiProgress: null,
      fiTarget: null,
      fiTargetNotRecorded: false,
      netWorthMarket: netWorth,
      netWorthCostBasis: netWorth, // overwritten by yearEndWealthMetrics
      houseValueCostBasis: 0, // overwritten by yearEndWealthMetrics
      averageAge: 0,
      effectiveIncome: 0,
      lifetimeEarnings: 0,
      annualExpenses: 0,
      fiRate: 0,
      fiRateIsDefault: false,
    };
  });
  return { history };
}
