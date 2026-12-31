/**
 * The year-end history's stored-year stages (lib/pure/net-worth/
 * year-end-rows.ts), on an invented household: a 401k and a brokerage
 * account, 2024 closed, 2025 still open. buildYearEndHistory's full rows
 * stay pinned in tests/baseline (netWorth.*, historical.*, milestones.*).
 */
import { describe, expect, it } from "vitest";
import type { TotalsRow } from "@/lib/pure/investments/performance-totals";
import {
  homeFiguresByYear,
  mortgageBalanceByYearFrom,
  storedYearEndRows,
  yearEndPerformance,
  yearEndPerformanceSummary,
} from "@/lib/pure/net-worth/year-end-rows";

const masters = new Map([
  [1, { accountType: "401k", parentCategory: "Retirement" }],
  [2, { accountType: "brokerage", parentCategory: "Portfolio" }],
]);
const resolveHistoryMaster = (acct: { performanceAccountId: number | null }) =>
  masters.get(acct.performanceAccountId!)!;

const accountRow = (
  id: number,
  year: number,
  performanceAccountId: number,
  begin: number,
  gain: number,
  contribs = 0,
  employer = 0,
) => ({
  id,
  year,
  institution: "Acme",
  accountLabel: `Acct ${performanceAccountId} (Acme)`,
  performanceAccountId,
  beginningBalance: String(begin),
  totalContributions: String(contribs),
  yearlyGainLoss: String(gain),
  endingBalance: String(begin + gain + contribs + employer),
  employerContributions: String(employer),
  distributions: "0",
  fees: "0",
  rollovers: "0",
});

const accountPerfRows = [
  accountRow(1, 2024, 1, 900, 40, 50, 10),
  accountRow(2, 2024, 2, 480, 20),
  accountRow(3, 2025, 1, 1000, 100),
];

/** A closed year's Performance total. */
const closedTotal = (
  year: number,
  category: TotalsRow["category"],
  endingBalance: number,
  annualReturnPct: number | null,
): TotalsRow => ({
  year,
  category,
  beginningBalance: 0,
  totalContributions: 0,
  employerContributions: 0,
  yearlyGainLoss: 0,
  endingBalance,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  annualReturnPct,
  lifetime: null,
});

const closedTotals = [
  closedTotal(2024, "401k/IRA", 999, null),
  closedTotal(2024, "Brokerage", 500, null),
  closedTotal(2024, "Portfolio", 1500.5, 0.05),
];

function performance() {
  const perf = yearEndPerformance(
    accountPerfRows,
    closedTotals,
    resolveHistoryMaster,
  );
  const summary = yearEndPerformanceSummary(
    accountPerfRows,
    closedTotals,
    perf.allPerfAccountYears,
    resolveHistoryMaster,
  );
  return { ...perf, ...summary };
}

describe("homeFiguresByYear", () => {
  it("accumulates home improvements through each year and reads each year's property tax", () => {
    const { homeImprovementsCumulativeByYear, propTaxByYear } =
      homeFiguresByYear(
        [
          { year: 2023, cost: "1000" },
          { year: 2025, cost: "500" },
        ],
        [{ yearEndDate: "2024-12-31" }],
        [
          { year: 2023, taxAmount: "100" },
          { year: 2024, taxAmount: "150" },
        ],
      );
    expect([...homeImprovementsCumulativeByYear]).toEqual([
      [2023, 1000],
      [2024, 1000],
      [2025, 1500],
    ]);
    expect([...propTaxByYear]).toEqual([
      [2023, 100],
      [2024, 150],
    ]);
  });
});

describe("yearEndPerformance", () => {
  it("totals the portfolio by account type and labels each account", () => {
    const { perfPortfolioByYear, perfByAccountByYear } = performance();
    expect(perfPortfolioByYear.get(2024)).toEqual({
      portfolioTotal: 1500,
      byType: { "401k": 1000, brokerage: 500 },
    });
    expect(perfByAccountByYear.get(2024)!.map((a) => a.label)).toEqual([
      "Acme — Acct 1",
      "Acme — Acct 2",
    ]);
  });

  it("takes a closed year's categories from its totals, an open year's from its accounts", () => {
    const { perfByCategoryByYear } = performance();
    expect(Object.keys(perfByCategoryByYear.get(2024)!)).toEqual([
      "401k/IRA",
      "Brokerage",
    ]);
    expect(perfByCategoryByYear.get(2024)!["401k/IRA"]).toEqual({
      endingBalance: 999,
      contributions: 0,
      employerMatch: 0,
      gainLoss: 0,
      distributions: 0,
      employerMatchDiscount: 0,
    });
    expect(perfByCategoryByYear.get(2025)!["401k/IRA"]).toMatchObject({
      endingBalance: 1100,
      gainLoss: 100,
    });
  });

  it("groups by parent category and takes a closed year's summary from its Portfolio total", () => {
    const { perfByParentCategoryByYear, perfSummaryByYear } = performance();
    expect(perfByParentCategoryByYear.get(2024)).toMatchObject({
      Retirement: { endingBalance: 1000, employerMatch: 10 },
      Portfolio: { endingBalance: 500 },
    });
    expect(perfSummaryByYear.get(2024)).toMatchObject({
      endingBalance: 1500.5,
      returnPct: 0.05,
    });
    expect(perfSummaryByYear.get(2025)).toMatchObject({
      beginningBalance: 1000,
      endingBalance: 1100,
    });
  });
});

describe("storedYearEndRows", () => {
  const nwRow = (yearEndDate: string) => ({
    yearEndDate,
    portfolioTotal: "1200",
    retirementTotal: "700",
    hsa: "100",
    ltBrokerage: "200",
    espp: "50",
    rBrokerage: "150",
    cash: "100",
    houseValue: "0",
    otherAssets: "25",
    mortgageBalance: "0",
    otherLiabilities: "5",
    grossIncome: "90000",
    combinedAgi: "80000",
    ssaEarnings: null,
    effectiveTaxRate: "0.12",
    taxesPaid: null,
    propertyTaxes: "300",
    portfolioByTaxLocation: null,
  });

  it("takes the tax split from the year's own last snapshot, else the one stored at its close", () => {
    const atClose = { retirement: { pre_tax: 700 }, portfolio: {} };
    const now = { retirement: { pre_tax: 650 }, portfolio: {} };
    const { history } = storedYearEndRows({
      ...performance(),
      nwRows: ["2019-12-31", "2024-12-31"].map((day) => ({
        ...nwRow(day),
        portfolioByTaxLocation: atClose,
      })),
      mortgageBalanceByYear: new Map(),
      homeImprovementsCumulativeByYear: new Map(),
      propTaxByYear: new Map(),
      taxSplitByYear: new Map([[2024, now]]),
    });
    expect(history.map((row) => row.portfolioByTaxLocation)).toEqual([
      atClose,
      now,
    ]);
  });

  it("builds a year's row from its records first, the stored row otherwise", () => {
    const perf = performance();
    const { mortgageBalanceByYear } = mortgageBalanceByYearFrom(
      [],
      [],
      [],
      new Date(2026, 0, 1),
    );
    expect(mortgageBalanceByYear.size).toBe(0);
    const { history } = storedYearEndRows({
      ...perf,
      nwRows: [nwRow("2019-12-31"), nwRow("2024-12-31")],
      mortgageBalanceByYear,
      homeImprovementsCumulativeByYear: new Map([[2024, 4000]]),
      propTaxByYear: new Map([[2024, 150]]),
      taxSplitByYear: new Map(),
    });
    const [old, closed] = history;
    expect(old).toMatchObject({
      year: 2019,
      isCurrent: false,
      portfolioTotal: 1200,
      portfolioByType: { "401k": 700, hsa: 100, brokerage: 400 },
      netWorth: 1320,
      propertyTaxes: 300,
      perfEndingBalance: null,
      homeImprovements: 0,
    });
    expect(closed).toMatchObject({
      year: 2024,
      portfolioTotal: 1500,
      netWorth: 1620,
      propertyTaxes: 150,
      perfEndingBalance: 1500.5,
      homeImprovements: 4000,
      effectiveTaxRate: 0.12,
      ssaEarnings: null,
      ytdRatio: 1,
    });
  });

  it("a year end reads the loans from the year the first one is owed", () => {
    const loan = {
      id: 1,
      name: "Home loan",
      isActive: true,
      refinancedFromId: null,
      paidOffDate: null,
      principalAndInterest: "1000",
      interestRate: "0",
      termYears: 30,
      originalLoanAmount: "360000",
      // Closed in December 2024.
      firstPaymentDate: "2025-02-01",
      apiBalance: null,
      apiBalanceDate: null,
    };
    const { mortgageBalanceByYear } = mortgageBalanceByYearFrom(
      [loan],
      [2023, 2024, 2025].map((y) => ({ yearEndDate: `${y}-12-31` })),
      [],
      new Date(2026, 2, 7),
    );
    expect([...mortgageBalanceByYear]).toEqual([
      [2024, 360_000],
      [2025, 349_000],
    ]);
  });

  it("reads a stored AGI of 0 as none entered", () => {
    const { history } = storedYearEndRows({
      ...performance(),
      nwRows: [
        { ...nwRow("2019-12-31"), combinedAgi: "0.00" },
        nwRow("2024-12-31"),
      ],
      mortgageBalanceByYear: new Map(),
      homeImprovementsCumulativeByYear: new Map(),
      propTaxByYear: new Map(),
      taxSplitByYear: new Map(),
    });
    expect(history.map((row) => row.combinedAgi)).toEqual([null, 80000]);
  });
  it("reads each by-year figure from its own field (a swapped pair moves a figure)", () => {
    const perf = performance();
    const { history } = storedYearEndRows({
      ...perf,
      nwRows: [nwRow("2024-12-31")],
      mortgageBalanceByYear: new Map([[2024, 300]]),
      homeImprovementsCumulativeByYear: new Map([[2024, 4000]]),
      propTaxByYear: new Map([[2024, 150]]),
      taxSplitByYear: new Map(),
    });
    const [row] = history;
    // Each of the three same-typed maps lands in its own field only.
    expect(row).toMatchObject({
      mortgageBalance: 300,
      homeImprovements: 4000,
      propertyTaxes: 150,
      netWorth: 1500 + 100 + 0 + 25 - 300 - 5,
    });
    // The by-category and by-parent-category maps share a type: each
    // keeps its own keys.
    expect(Object.keys(row!.performanceByCategory)).toEqual([
      "401k/IRA",
      "Brokerage",
    ]);
    expect(Object.keys(row!.performanceByParentCategory).sort()).toEqual([
      "Portfolio",
      "Retirement",
    ]);
    // The portfolio total and the summary come from their own maps.
    expect(row!.portfolioTotal).toBe(1500);
    expect(row!.perfEndingBalance).toBe(1500.5);
    expect(row!.perfByAccount.map((a) => a.label)).toEqual([
      "Acme — Acct 1",
      "Acme — Acct 2",
    ]);
  });
});
