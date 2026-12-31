/** The Performance page's rows: which row an edit changes, which years are closed, and what the tabs
 *  and lifetime cards read. Invented figures. */
import { describe, expect, it } from "vitest";
import {
  performanceTotals,
  type AccountYear,
  type HistoryYear,
} from "@/lib/pure/investments/performance-totals";
import {
  performanceCategories,
  performanceLifetimeFlows,
  performancePageRows,
} from "@/lib/pure/investments/performance-page-rows";

const FLOWS = {
  beginningBalance: 1000,
  totalContributions: 0,
  yearlyGainLoss: 0,
  endingBalance: 1000,
  employerContributions: 0,
  distributions: 15,
  fees: 5,
  rollovers: 0,
};
const record = (year: number, category: string): AccountYear => ({
  ...FLOWS,
  year,
  category,
  isRetirement: category !== "Brokerage",
});
const history = (year: number, category: string): HistoryYear => ({
  ...FLOWS,
  year,
  category,
  lifetimeGains: 40,
  lifetimeContributions: 0,
  lifetimeMatch: 0,
  annualReturnPct: null,
});

const records = [record(2025, "401k/IRA"), record(2025, "Brokerage")];
const typed = [
  { id: 7, ...history(2024, "HSA") },
  { id: 8, ...history(2025, "HSA") },
  { id: 9, ...history(2025, "Brokerage") },
];
const { rows } = performanceTotals({
  records,
  history: typed,
  accounts: records,
});

describe("performancePageRows", () => {
  const page = performancePageRows(
    rows,
    { records, history: typed, closedYears: new Set([2024]) },
    2025,
  );
  const of = (year: number, category: string) =>
    page.find((r) => r.year === year && r.category === category)!;

  it("an edit changes the history row where no account stands behind the category, else nothing", () => {
    expect(of(2024, "HSA").id).toBe(7);
    expect(of(2025, "HSA").id).toBe(8);
    expect(of(2025, "Brokerage").id).toBe(-1);
    expect(of(2025, "401k/IRA").id).toBe(-1);
    expect(of(2025, "Portfolio").id).toBe(-1);
  });

  it("says which year is closed and which is current", () => {
    expect(of(2024, "HSA")).toMatchObject({
      isFinalized: true,
      isCurrentYear: false,
    });
    expect(of(2025, "HSA")).toMatchObject({
      isFinalized: false,
      isCurrentYear: true,
    });
  });

  it("says which rows count recorded history, and not where it brings only a return or a lifetime", () => {
    const zeros = Object.fromEntries(
      Object.keys(FLOWS).map((f) => [f, 0]),
    ) as typeof FLOWS;
    const marked = (more: typeof typed) =>
      performancePageRows(
        rows,
        { records, history: more, closedYears: new Set() },
        null,
      )
        .filter((r) => r.holdsHistory)
        .map((r) => `${r.year} ${r.category}`);
    expect(marked([typed[2]!])).toEqual(["2025 Brokerage", "2025 Portfolio"]);
    expect(marked([typed[1]!])).toEqual([
      "2025 HSA",
      "2025 Portfolio",
      "2025 Retirement",
    ]);
    expect(marked([{ ...typed[1]!, ...zeros, annualReturnPct: 0.1 }])).toEqual(
      [],
    );
  });

  it("gives every row its lifetime, and Retirement none", () => {
    expect(of(2025, "HSA").lifetimeGains).toBe(80);
    expect(of(2025, "Retirement")).toMatchObject({
      lifetimeGains: null,
      lifetimeContributions: null,
      lifetimeMatch: null,
    });
  });
});

describe("what the tabs and lifetime cards read", () => {
  it("lists the account-type categories, then the rollups", () => {
    expect(performanceCategories(rows)).toEqual({
      accountTypeCategories: ["401k/IRA", "Brokerage", "HSA"],
      parentCategories: ["Retirement", "Portfolio"],
      categories: ["401k/IRA", "Brokerage", "HSA", "Retirement", "Portfolio"],
    });
  });

  it("adds up fees and distributions over the Portfolio rows", () => {
    // 2024's HSA; 2025's four.
    expect(performanceLifetimeFlows(rows)).toEqual({
      lifetimeFees: 25,
      lifetimeDistributions: 75,
    });
  });
});
