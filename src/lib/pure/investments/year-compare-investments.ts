/** Two years of Performance rows side by side: which rows are one account's, and each pair's
 *  figures as Performance has them. */
import { YEAR_COMPARE_INVESTMENT_ROWS as ROWS } from "@/lib/config/display-labels/year-compare-rows";
import {
  compareMoney,
  compareRate,
  compareSigned,
  type CompareRow,
} from "@/lib/pure/net-worth/year-compare";
import type { YearFlows } from "./return-capital";

/** A Performance row's figures: an account's, or a category's. */
export type PerformanceYear = YearFlows & {
  yearlyGainLoss: number;
  endingBalance: number;
  annualReturnPct: number | null;
};
/** One thing's rows in the two years; null in a year it has none. */
export type YearPair<Row> = Record<"earlier" | "later", Row | null>;

type InvestmentRow = keyof typeof ROWS;

/** Start, flows, growth, end and return. Withdrawals, transfers and fees show when either year
 *  has any. A `balancesOnly` year has its start and end; the rest is missing. */
export function investmentRows(
  { earlier, later }: YearPair<PerformanceYear>,
  balancesOnly = { earlier: false, later: false },
): CompareRow<InvestmentRow>[] {
  const both = (key: keyof PerformanceYear) => {
    const isBalance = key === "beginningBalance" || key === "endingBalance";
    return {
      earlier:
        earlier && (isBalance || !balancesOnly.earlier) ? earlier[key] : null,
      later: later && (isBalance || !balancesOnly.later) ? later[key] : null,
    };
  };
  const money = (name: InvestmentRow, key: keyof PerformanceYear) =>
    compareMoney(name, ROWS[name], both(key));
  const signed = (name: InvestmentRow, key: keyof PerformanceYear) =>
    compareSigned(name, ROWS[name], both(key));
  const whenAny = (
    row: CompareRow<InvestmentRow>,
  ): CompareRow<InvestmentRow>[] => (row.earlier || row.later ? [row] : []);
  const returns = both("annualReturnPct");
  return [
    money("start", "beginningBalance"),
    money("moneyIn", "totalContributions"),
    signed("growth", "yearlyGainLoss"),
    ...whenAny(money("takenOut", "distributions")),
    ...whenAny(signed("moved", "rollovers")),
    ...whenAny(money("accountFees", "fees")),
    money("end", "endingBalance"),
    {
      ...compareRate("yearReturn", ROWS.yearReturn, returns),
      // The year is recorded, but its capital gives no return.
      noFigure: {
        earlier:
          earlier !== null && !balancesOnly.earlier && returns.earlier === null,
        later: later !== null && !balancesOnly.later && returns.later === null,
      },
    },
  ];
}

type AccountRow = {
  performanceAccountId: number | null;
  ownerPersonId: number | null;
};

/** A year's account rows in the order Compare Years lists them. */
export function accountsInYear<
  Row extends { year: number; displayOrder: number; institution: string },
>(rows: readonly Row[], year: number | undefined): Row[] {
  return rows
    .filter((r) => r.year === year)
    .sort(
      (a, b) =>
        a.displayOrder - b.displayOrder ||
        a.institution.localeCompare(b.institution),
    );
}

const single = <Row>(rows: readonly Row[]) => rows.length <= 1;

/** Each account's rows in the two years, in `earlier` then `later` order. An account with a row
 *  per person pairs each person's. Rows that can't be told apart stand alone, never compared. */
export function pairAccountRows<Row extends AccountRow>(
  earlier: readonly Row[],
  later: readonly Row[],
): YearPair<Row>[] {
  const pairBy = (
    a: readonly Row[],
    b: readonly Row[],
    keyOf: (row: Row) => number | null,
    clash: (a: Row[], b: Row[]) => YearPair<Row>[],
  ) =>
    [...new Set([...a, ...b].map(keyOf))].flatMap((key) => {
      const ofA = a.filter((r) => keyOf(r) === key);
      const ofB = b.filter((r) => keyOf(r) === key);
      return single(ofA) && single(ofB)
        ? [{ earlier: ofA[0] ?? null, later: ofB[0] ?? null }]
        : clash(ofA, ofB);
    });
  return pairBy(
    earlier,
    later,
    (r) => r.performanceAccountId,
    (a, b) =>
      pairBy(
        a,
        b,
        (r) => r.ownerPersonId,
        (c, d) => [
          ...c.map((row) => ({ earlier: row, later: null })),
          ...d.map((row) => ({ earlier: null, later: row })),
        ],
      ),
  );
}
