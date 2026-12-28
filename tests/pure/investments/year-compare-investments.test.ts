/** Two Performance years side by side, and which rows are one account's. Invented figures. */
import { describe, expect, it } from "vitest";
import {
  investmentRows,
  pairAccountRows,
} from "@/lib/pure/investments/year-compare-investments";

const YEAR = {
  beginningBalance: 100_000,
  totalContributions: 10_000,
  yearlyGainLoss: 8_400,
  endingBalance: 118_400,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  annualReturnPct: 0.08,
};
const byName = (rows: ReturnType<typeof investmentRows>) =>
  Object.fromEntries(rows.map((r) => [r.name, r]));

describe("investmentRows", () => {
  it("compares each figure, the return in points", () => {
    const later = {
      ...YEAR,
      beginningBalance: 118_400,
      yearlyGainLoss: -2_000,
      endingBalance: 126_400,
      annualReturnPct: -0.02,
    };
    const rows = byName(investmentRows({ earlier: YEAR, later }));
    expect(Object.keys(rows)).toEqual([
      "start",
      "moneyIn",
      "growth",
      "end",
      "yearReturn",
    ]);
    expect(rows.start).toMatchObject({ change: 18_400, changePercent: 0.184 });
    // Growth can change sign, so a percent of it would mislead.
    expect(rows.growth).toMatchObject({ change: -10_400, changePercent: null });
    expect(rows.yearReturn).toMatchObject({
      unit: "rate",
      earlier: 0.08,
      later: -0.02,
      change: -0.1,
      changePercent: null,
    });
  });

  it("shows withdrawals, transfers and fees when either year has any", () => {
    const later = { ...YEAR, distributions: 500, fees: 40, rollovers: -3_000 };
    expect(byName(investmentRows({ earlier: YEAR, later }))).toMatchObject({
      takenOut: { earlier: 0, later: 500 },
      moved: { earlier: 0, later: -3_000 },
      accountFees: { earlier: 0, later: 40 },
    });
  });

  it("shows a year's balances alone when nobody has typed into it", () => {
    const rows = byName(
      investmentRows(
        { earlier: YEAR, later: YEAR },
        { earlier: false, later: true },
      ),
    );
    expect(rows.start?.later).toBe(YEAR.beginningBalance);
    expect(rows.end?.later).toBe(YEAR.endingBalance);
    expect(rows.moneyIn).toMatchObject({ later: null, change: null });
    expect(rows.yearReturn).toMatchObject({
      later: null,
      noFigure: { earlier: false, later: false },
    });
  });

  it("tells a year with no row from a year whose capital gives no return", () => {
    const later = { ...YEAR, annualReturnPct: null };
    const { start, yearReturn } = byName(
      investmentRows({ earlier: null, later }),
    );
    expect(start).toMatchObject({ earlier: null, change: null });
    expect(yearReturn).toMatchObject({
      earlier: null,
      later: null,
      change: null,
      noFigure: { earlier: false, later: true },
    });
  });
});

describe("pairAccountRows", () => {
  const row = (
    id: number,
    performanceAccountId: number,
    ownerPersonId: number | null = null,
  ) => ({ id, performanceAccountId, ownerPersonId });
  const ids = (
    pairs: ReturnType<typeof pairAccountRows<ReturnType<typeof row>>>,
  ) =>
    pairs.map(({ earlier, later }) => [earlier?.id ?? null, later?.id ?? null]);

  it("pairs by account, whoever each year's row names", () => {
    expect(
      ids(
        pairAccountRows([row(1, 10, 1), row(2, 11)], [row(3, 12), row(4, 10)]),
      ),
    ).toEqual([
      [1, 4],
      [2, null],
      [null, 3],
    ]);
  });

  it("pairs each person's row of an account two people hold", () => {
    expect(
      ids(
        pairAccountRows(
          [row(1, 10, 1), row(2, 10, 2)],
          [row(3, 10, 2), row(4, 10, 1)],
        ),
      ),
    ).toEqual([
      [1, 4],
      [2, 3],
    ]);
  });

  it("never compares a joint row with one person's, or rows it can't tell apart", () => {
    expect(
      ids(pairAccountRows([row(1, 10)], [row(2, 10, 1), row(3, 10, 2)])),
    ).toEqual([
      [1, null],
      [null, 2],
      [null, 3],
    ]);
    expect(
      ids(pairAccountRows([row(1, 10, 1)], [row(2, 10, 1), row(3, 10, 1)])),
    ).toEqual([
      [1, null],
      [null, 2],
      [null, 3],
    ]);
  });
});
