/**
 * The relocation move: the planned move year, else the earliest safe move, and the figures read
 * from the runs the table's columns show (fictional figures, worked by hand).
 */
import { describe, it, expect } from "vitest";
import {
  blendedPath,
  comparisonRows,
  relocationMove,
  relocationMoveFigures,
  shownMove,
} from "@/lib/pure/retirement/relocation-move";
import { precomputePurchases } from "@/lib/pure/retirement/relocation";
import {
  relocationFiTargets,
  TODAYS_BUDGET_SPENDING,
  type FiSpending,
} from "@/lib/pure/net-worth/fi-target";

// 10% a year from the end of 2026, so a $1,000 target is $1,000, $1,100, $1,210 at the
// close of 2026, 2027 and 2028.
const prices = {
  planStart: { year: 2026, yearShareLeft: 0 },
  annualInflation: 0.1,
};
const run = { yearZero: 2026, retirementYear: 2030 };

const row = (
  year: number,
  currentBalance: number,
  relocationBalance: number,
  largePurchaseImpact = 0,
) => ({
  year,
  age: year - 1990,
  currentBalance,
  relocationBalance,
  largePurchaseImpact,
});
const blendedRow = (
  year: number,
  balance: number,
  largePurchaseImpact = 0,
) => ({
  year,
  age: year - 1990,
  balance,
  largePurchaseImpact,
});

const planned = (year: number) => shownMove(year, null);

const base = {
  move: null,
  run,
  rows: [row(2026, 900, 900), row(2027, 1100, 1000), row(2028, 1300, 1250)],
  blendedRows: null,
  fiTargets: { current: 1000, relocation: 1000 },
  prices,
};

describe("relocationMoveFigures", () => {
  it("the move is the planned year when set, else the earliest safe move, else none", () => {
    expect(shownMove(2029, 2027)).toEqual({ year: 2029, source: "planned" });
    expect(shownMove(null, 2027)).toEqual({ year: 2027, source: "earliest" });
    expect(shownMove(null, null)).toBeNull();
  });

  it("each side's FI year is its first closing balance at the target in that December's prices", () => {
    // Current: 2027 closes at $1,100, which meets $1,100. Move now: 2027's $1,000 is short of
    // $1,100; 2028's $1,250 meets $1,210.
    const figures = relocationMoveFigures(base);
    expect([figures.currentFiYear, figures.relocationFiYear]).toEqual([
      2027, 2028,
    ]);
    expect(figures.reasons).toEqual([]);
  });

  it("year 0 counts", () => {
    const figures = relocationMoveFigures({
      ...base,
      rows: [row(2026, 1000, 999.99)],
    });
    expect([figures.currentFiYear, figures.relocationFiYear]).toEqual([
      2026,
      null,
    ]);
  });

  it("an arm Social Security covers needs no portfolio: its first year counts", () => {
    const figures = relocationMoveFigures({
      ...base,
      fiTargets: { current: null, relocation: null },
    });
    expect([figures.currentFiYear, figures.relocationFiYear]).toEqual([
      2026, 2026,
    ]);
  });

  it.each([shownMove(2028, 2026), shownMove(null, 2028)])(
    "the relocation side reads the path of the move %j, not the move-now run",
    (move) => {
      // The move's path stays on today's budget longer and meets $1,100 in 2027.
      const figures = relocationMoveFigures({
        ...base,
        move,
        blendedRows: [
          blendedRow(2026, 900),
          blendedRow(2027, 1100),
          blendedRow(2028, 1250),
        ],
      });
      expect(figures.relocationFiYear).toBe(2027);
      expect(figures.currentFiYear).toBe(2027);
    },
  );

  it("the purchases' figure is the move path's net cash over the working years", () => {
    // Move now: a $60,000 home in 2027 and a $25,000 net sale gain in 2028.
    expect(
      relocationMoveFigures({
        ...base,
        rows: [
          row(2026, 0, 0),
          row(2027, 0, 0, -60000),
          row(2028, 0, 0, 25000),
        ],
      }).purchaseHit,
    ).toBe(35000);
    // A 2028 move skips the 2027 home (its row reads $0), so only the gain is left.
    expect(
      relocationMoveFigures({
        ...base,
        move: planned(2028),
        blendedRows: [
          blendedRow(2026, 0),
          blendedRow(2027, 0),
          blendedRow(2028, 0, 25000),
        ],
      }).purchaseHit,
    ).toBe(-25000);
  });

  it("says so when the move path never meets its target before retirement", () => {
    const figures = relocationMoveFigures({
      ...base,
      fiTargets: { current: 1000, relocation: 5000 },
    });
    expect(figures.relocationFiYear).toBeNull();
    // It names the move it judges: move now when no move works, else the move by its year.
    expect(figures.reasons).toEqual([
      { kind: "fi-not-reached-by-retirement", moveYear: null },
    ]);
    for (const move of [planned(2028), shownMove(null, 2028)])
      expect(
        relocationMoveFigures({
          ...base,
          move,
          blendedRows: base.rows.map((r) => blendedRow(r.year, 0)),
        }).reasons,
      ).toEqual([{ kind: "fi-not-reached-by-retirement", moveYear: 2028 }]);
    expect(relocationMoveFigures({ ...base, rows: [] }).reasons).toEqual([]);
  });

  it("names a planned year after retirement starts; one by year 0 or while working is fine", () => {
    const reasons = (plannedYear: number, yearZero = 2026) =>
      relocationMoveFigures({
        ...base,
        move: planned(plannedYear),
        run: { ...run, yearZero },
        blendedRows: base.rows.map((r) => blendedRow(r.year, r.currentBalance)),
      }).reasons;
    expect(reasons(2030)).toEqual([
      { kind: "move-after-retirement", moveYear: 2030 },
    ]);
    expect(reasons(2029)).toEqual([]);
    // Already retired: a move by year 0 runs on the relocation run from its first year.
    expect(reasons(2031, 2031)).toEqual([]);
  });
});

const engineRow = (year: number, balance: number) => ({
  year,
  age: year - 1990 + 0.5,
  retirementBalance: balance,
  totalEmployee: 100,
  totalEmployer: 50,
  projectedExpenses: 40000,
  individualAccountBalances: [],
});

describe("relocationMove: the FI target counts the purchases the shown move makes", () => {
  // A house in 2029: $240,000 financed at 6% for 30 years is $1,438.92 a month, and $400 upkeep:
  // $1,838.92. A car owned since 2024: its $1,000 a month ended in 2026; $100 upkeep goes on.
  const purchases = precomputePurchases([
    {
      name: "House",
      purchasePrice: 300_000,
      downPaymentPercent: 0.2,
      loanRate: 0.06,
      loanTermYears: 30,
      ongoingMonthlyCost: 400,
      purchaseYear: 2029,
    },
    {
      name: "Car",
      purchasePrice: 36_000,
      downPaymentPercent: 0,
      loanRate: 0,
      loanTermYears: 3,
      ongoingMonthlyCost: 100,
      purchaseYear: 2024,
    },
  ]);
  const accumulation = [
    engineRow(2026, 1_000_000),
    engineRow(2027, 1_300_000),
  ].map((r) => ({ ...r, phase: "accumulation" as const }));
  const moveRun = () =>
    // eslint-disable-next-line no-restricted-syntax -- a minimal run: blendedPath and assessPlan read only these fields
    ({ projectionByYear: accumulation }) as unknown as Parameters<
      typeof blendedPath
    >[0];
  const shown = (
    plannedYear: number | null,
    earliestYear: number | null,
    spending: FiSpending = TODAYS_BUDGET_SPENDING,
  ) => {
    const r = relocationMove({
      plannedYear,
      earliestYear,
      run: { retirementYear: 2040 },
      yearZero: 2026,
      stay: moveRun(),
      moveRun,
      accumulation: { current: accumulation, relocation: accumulation },
      adjustmentYears: new Set(),
      skippedBy: () => [],
      purchases,
      // $48,000 a year on each side, at a 4% FI rate.
      fiTargetsFor: (monthly) =>
        relocationFiTargets(
          { current: 48_000, relocation: 48_000 + monthly * 12 },
          spending,
          0.04,
        ),
      prices: { ...prices, annualInflation: 0 },
    });
    return {
      monthly: r.purchaseMonthlyCost,
      current: r.currentFiTarget,
      target: r.relocationFiTarget,
      fiYear: r.relocationFiYear,
    };
  };
  // ($48,000 + 12 × $1,938.92) ÷ 4%: more than the path ever holds.
  const everyPurchase = {
    monthly: 1938.92,
    current: 1_200_000,
    target: expect.closeTo(1_781_676, 2),
    fiYear: null,
  };
  // ($48,000 + 12 × $100) ÷ 4%. The car's loan ended before 2029, so skipping the house doesn't
  // bring its $1,000 back.
  const withoutHouse = {
    monthly: 100,
    current: 1_200_000,
    target: expect.closeTo(1_230_000, 2),
    fiYear: 2027,
  };

  it.each([
    ["a planned move after the house", 2030, 2026, withoutHouse],
    ["an earliest move after the house", null, 2030, withoutHouse],
    ["a planned move that buys the house", 2028, 2030, everyPurchase],
    ["an earliest move that buys the house", null, 2026, everyPurchase],
    ["no move works", null, null, everyPurchase],
  ])("%s", (_name, plannedYear, earliestYear, expected) => {
    expect(shown(plannedYear, earliestYear)).toEqual(expected);
  });

  it("Social Security that covers the spending without the house leaves no target", () => {
    // Without the house $49,200 is under $50,000; with it, ($71,267.04 − $50,000) ÷ 4%.
    const spending: FiSpending = {
      mode: "retirement_budget",
      retirementBudget: 48_000,
      socialSecurity: 50_000,
    };
    expect(shown(2030, null, spending).target).toBeNull();
    expect(shown(2028, null, spending).target).toBeCloseTo(531_676, 2);
  });
});

describe("comparisonRows", () => {
  it("puts each year of the move-now run beside the current run's, with its adjustment and purchase cash", () => {
    const rows = comparisonRows(
      [engineRow(2026, 1000), engineRow(2027, 2000)],
      [engineRow(2026, 900), engineRow(2027, 1800), engineRow(2028, 2500)],
      new Set([2027]),
      new Map([[2026, -500]]),
    );
    expect(rows).toEqual([
      {
        year: 2026,
        age: 36,
        currentContribution: 150,
        currentBalance: 1000,
        relocationContribution: 150,
        relocationBalance: 900,
        delta: -100,
        relocationExpenses: 40000,
        hasAdjustment: false,
        largePurchaseImpact: -500,
      },
      {
        year: 2027,
        age: 37,
        currentContribution: 150,
        currentBalance: 2000,
        relocationContribution: 150,
        relocationBalance: 1800,
        delta: -200,
        relocationExpenses: 40000,
        hasAdjustment: true,
        largePurchaseImpact: 0,
      },
    ]);
  });

  it("blendedPath: the years from the move are the relocation's, with their adjustment and purchase cash", () => {
    const projectionByYear = [2026, 2027, 2028].map((year) => ({
      ...engineRow(year, 1000 * (year - 2025)),
      phase: "accumulation" as const,
    }));
    // eslint-disable-next-line no-restricted-syntax -- a minimal run: blendedPath and assessPlan read only these fields
    const run = { projectionByYear } as unknown as Parameters<
      typeof blendedPath
    >[0];
    const path = blendedPath(
      run,
      run,
      2027,
      new Set([2026, 2028]),
      new Map([
        [2026, -300],
        [2028, -700],
      ]),
    );
    expect(
      path.rows.map((r) => [
        r.year,
        r.phase,
        r.hasAdjustment,
        r.largePurchaseImpact,
      ]),
    ).toEqual([
      [2026, "current", false, 0],
      [2027, "relocation", false, 0],
      [2028, "relocation", true, -700],
    ]);
    expect(path.balanceAtRetirement).toBe(3000);
  });
});
