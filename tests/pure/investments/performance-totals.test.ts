/** Performance's totals worked out from account records and history rows. Every expected figure is
 *  worked by hand from the records typed here, not read from the function. */
import { describe, expect, it } from "vitest";
import {
  performanceTotals,
  type AccountYear,
  type HistoryYear,
  type YearFigures,
} from "@/lib/pure/investments/performance-totals";

const K401 = { category: "401k/IRA", isRetirement: true };
const BROKERAGE = { category: "Brokerage", isRetirement: false };
const RETIREMENT_BROKERAGE = { category: "Brokerage", isRetirement: true };

const NOTHING: YearFigures = {
  beginningBalance: 0,
  totalContributions: 0,
  yearlyGainLoss: 0,
  endingBalance: 0,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
};
const record = (
  year: number,
  placement: Pick<AccountYear, "category" | "isRetirement">,
  figures: Partial<YearFigures>,
): AccountYear => ({ year, ...placement, ...NOTHING, ...figures });
const history = (
  year: number,
  category: string,
  figures: Partial<HistoryYear>,
): HistoryYear => ({
  year,
  category,
  ...NOTHING,
  lifetimeGains: 0,
  lifetimeContributions: 0,
  lifetimeMatch: 0,
  annualReturnPct: null,
  ...figures,
});
const lifetime = (gains: number, contributions: number, match: number) => ({
  lifetimeGains: gains,
  lifetimeContributions: contributions,
  lifetimeMatch: match,
});
type Input = Parameters<typeof performanceTotals>[0];
const totalsOf = (input: Partial<Input>) => {
  const { rows, unsplitYears } = performanceTotals({
    records: [],
    history: [],
    accounts: [],
    ...input,
  });
  return {
    unsplitYears,
    of: (year: number, category: string) =>
      rows.find((r) => r.year === year && r.category === category),
  };
};

/** A 401(k), an IRA and a brokerage account over two years. */
const RECORDS = [
  record(2024, K401, {
    beginningBalance: 100_000,
    totalContributions: 12_000,
    employerContributions: 4_000,
    fees: 100,
    yearlyGainLoss: 9_600,
    endingBalance: 121_500,
  }),
  record(2024, K401, {
    beginningBalance: 20_000,
    totalContributions: 7_000,
    yearlyGainLoss: 1_500,
    endingBalance: 28_500,
  }),
  record(2024, BROKERAGE, {
    beginningBalance: 50_000,
    distributions: 2_000,
    yearlyGainLoss: 4_000,
    endingBalance: 52_000,
  }),
  record(2025, K401, {
    beginningBalance: 121_500,
    totalContributions: 13_000,
    employerContributions: 4_200,
    fees: 100,
    yearlyGainLoss: -6_000,
    endingBalance: 128_400,
  }),
  record(2025, K401, {
    beginningBalance: 28_500,
    totalContributions: 7_000,
    yearlyGainLoss: -1_500,
    endingBalance: 34_000,
  }),
  record(2025, BROKERAGE, {
    beginningBalance: 52_000,
    totalContributions: 5_000,
    yearlyGainLoss: -2_000,
    endingBalance: 55_000,
  }),
];

describe("performanceTotals", () => {
  it("adds each category's accounts, with the return on the year's money", () => {
    const { of } = totalsOf({ records: RECORDS });
    expect(of(2024, "401k/IRA")).toMatchObject({
      beginningBalance: 120_000,
      totalContributions: 19_000,
      employerContributions: 4_000,
      fees: 100,
      yearlyGainLoss: 11_100,
      endingBalance: 150_000,
    });
    // 11,100 on 120,000 and half of (19,000 in, 100 out).
    expect(of(2024, "401k/IRA")!.annualReturnPct).toBeCloseTo(
      11_100 / 129_450,
      12,
    );
    // 4,000 on 50,000 less half of the 2,000 taken out.
    expect(of(2024, "Brokerage")!.annualReturnPct).toBeCloseTo(
      4_000 / 49_000,
      12,
    );
  });

  it("adds the categories into Portfolio and the Retirement accounts into Retirement", () => {
    const { of, unsplitYears } = totalsOf({ records: RECORDS });
    expect(of(2024, "Portfolio")).toMatchObject({
      beginningBalance: 170_000,
      totalContributions: 19_000,
      distributions: 2_000,
      fees: 100,
      yearlyGainLoss: 15_100,
      endingBalance: 202_000,
    });
    // 15,100 on 170,000 and half of (19,000 in, 2,100 out).
    expect(of(2024, "Portfolio")!.annualReturnPct).toBeCloseTo(
      15_100 / 178_450,
      12,
    );
    expect(of(2024, "Retirement")).toMatchObject({
      beginningBalance: 120_000,
      endingBalance: 150_000,
      lifetime: null,
    });
    expect(unsplitYears).toEqual([]);
  });

  it("runs the lifetime totals from year to year", () => {
    const { of } = totalsOf({ records: RECORDS });
    expect(of(2024, "Portfolio")!.lifetime).toEqual(
      lifetime(15_100, 19_000, 4_000),
    );
    expect(of(2025, "401k/IRA")!.lifetime).toEqual(
      lifetime(3_600, 39_000, 8_200),
    );
    expect(of(2025, "Brokerage")!.lifetime).toEqual(lifetime(2_000, 5_000, 0));
    expect(of(2025, "Portfolio")!.lifetime).toEqual(
      lifetime(5_600, 44_000, 8_200),
    );
  });

  it("moves every later lifetime total when a past year's record changes", () => {
    const [first, ...rest] = RECORDS;
    const { of } = totalsOf({
      records: [{ ...first!, totalContributions: 13_000 }, ...rest],
    });
    expect(of(2025, "Portfolio")!.lifetime!.lifetimeContributions).toBe(45_000);
  });

  it("keeps a closed account's lifetime in Portfolio after its last year", () => {
    const { of } = totalsOf({
      records: RECORDS.filter((r) => r.year === 2024 || r.isRetirement),
    });
    expect(of(2025, "Brokerage")).toBeUndefined();
    expect(of(2025, "Portfolio")!.lifetime!.lifetimeGains).toBe(7_600);
  });

  it("starts a category from what a history row brings in from before its first year", () => {
    const { of } = totalsOf({
      records: RECORDS,
      history: [history(2024, "401k/IRA", lifetime(30_000, 80_000, 15_000))],
    });
    expect(of(2024, "401k/IRA")!.endingBalance).toBe(150_000);
    expect(of(2025, "401k/IRA")!.lifetime).toEqual(
      lifetime(33_600, 119_000, 23_200),
    );
    expect(of(2025, "Portfolio")!.lifetime).toEqual(
      lifetime(35_600, 124_000, 23_200),
    );
  });

  it("adds a history row's figures to the year's accounts, and to Retirement", () => {
    const { of } = totalsOf({
      records: RECORDS,
      history: [
        history(2024, "401k/IRA", {
          yearlyGainLoss: 500,
          endingBalance: 500,
        }),
      ],
    });
    expect(of(2024, "401k/IRA")!.endingBalance).toBe(150_500);
    expect(of(2024, "Retirement")!.endingBalance).toBe(150_500);
    expect(of(2024, "Portfolio")!.endingBalance).toBe(202_500);
    expect(of(2025, "Portfolio")!.lifetime!.lifetimeGains).toBe(6_100);
  });

  it("shows a year no account has a record in from its history rows alone", () => {
    const { of } = totalsOf({
      records: RECORDS,
      history: [
        history(2023, "HSA", {
          beginningBalance: 1_000,
          totalContributions: 3_000,
          yearlyGainLoss: 200,
          endingBalance: 4_200,
        }),
      ],
    });
    // 200 on 1,000 and half of the 3,000 that came in.
    expect(of(2023, "HSA")!.annualReturnPct).toBeCloseTo(0.08, 12);
    expect(of(2023, "Portfolio")).toMatchObject({ endingBalance: 4_200 });
    expect(of(2023, "Retirement")).toMatchObject({ endingBalance: 4_200 });
    expect(of(2025, "Portfolio")!.lifetime!.lifetimeGains).toBe(5_800);
  });

  it("carries a Portfolio-only year's history into the later Portfolio totals", () => {
    const { of, unsplitYears } = totalsOf({
      records: RECORDS,
      history: [
        history(2023, "Portfolio", {
          beginningBalance: 90_000,
          totalContributions: 10_000,
          yearlyGainLoss: 5_000,
          endingBalance: 105_000,
          ...lifetime(20_000, 60_000, 0),
        }),
      ],
    });
    expect(of(2023, "Portfolio")!.lifetime).toEqual(
      lifetime(25_000, 70_000, 0),
    );
    expect(of(2023, "Retirement")).toBeUndefined();
    expect(of(2025, "Portfolio")!.lifetime).toEqual(
      lifetime(30_600, 114_000, 8_200),
    );
    expect(unsplitYears).toEqual([]);
  });

  it("shows a recorded return as recorded, on Portfolio too when it is the only category", () => {
    const only = RECORDS.filter((r) => r.isRetirement);
    const recorded = [history(2024, "401k/IRA", { annualReturnPct: 0.057 })];
    const alone = totalsOf({ records: only, history: recorded });
    expect(alone.of(2024, "401k/IRA")!.annualReturnPct).toBe(0.057);
    expect(alone.of(2024, "Portfolio")!.annualReturnPct).toBe(0.057);
    expect(alone.of(2024, "Retirement")!.annualReturnPct).toBeCloseTo(
      11_100 / 129_450,
      12,
    );
    const both = totalsOf({ records: RECORDS, history: recorded });
    expect(both.of(2024, "Portfolio")!.annualReturnPct).toBeCloseTo(
      15_100 / 178_450,
      12,
    );
  });

  it("has no return where the year's money comes to nothing", () => {
    const { of } = totalsOf({
      records: [record(2024, K401, { yearlyGainLoss: 10, endingBalance: 10 })],
    });
    expect(of(2024, "401k/IRA")!.annualReturnPct).toBeNull();
  });

  describe("Retirement, with brokerage accounts of both kinds", () => {
    const records = [
      record(2024, RETIREMENT_BROKERAGE, {
        beginningBalance: 10_000,
        endingBalance: 10_000,
      }),
      record(2024, BROKERAGE, {
        beginningBalance: 30_000,
        endingBalance: 30_000,
      }),
    ];
    const difference = history(2024, "Brokerage", { endingBalance: 700 });

    it("counts the Retirement accounts alone", () => {
      expect(totalsOf({ records }).of(2024, "Retirement")).toMatchObject({
        beginningBalance: 10_000,
        endingBalance: 10_000,
      });
    });

    it("leaves out a year whose history money can't be told apart, and says why", () => {
      const withAccounts = totalsOf({ records, history: [difference] });
      expect(withAccounts.of(2024, "Retirement")).toBeUndefined();
      expect(withAccounts.of(2024, "Portfolio")!.endingBalance).toBe(40_700);
      expect(withAccounts.unsplitYears).toEqual([
        { year: 2024, reason: "accountsDiffer" },
      ]);
      const without = totalsOf({
        history: [difference],
        accounts: [RETIREMENT_BROKERAGE],
      });
      expect(without.unsplitYears).toEqual([
        { year: 2024, reason: "noAccounts" },
      ]);
    });

    it("still splits when the year's history only moves money between categories", () => {
      const { of } = totalsOf({
        records,
        history: [difference, history(2024, "HSA", { endingBalance: -700 })],
      });
      expect(of(2024, "Retirement")!.endingBalance).toBe(10_000);
      expect(of(2024, "Portfolio")!.endingBalance).toBe(40_000);
    });
  });

  it("adds cents exactly", () => {
    const cents = Array.from({ length: 10 }, () =>
      record(2024, K401, { endingBalance: 0.1 }),
    );
    expect(
      totalsOf({ records: cents }).of(2024, "Portfolio")!.endingBalance,
    ).toBe(1);
  });
});
