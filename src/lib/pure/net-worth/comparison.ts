/** Net worth at two dates, and the change between them. A figure not recorded
 *  by a date is null there, and so are that date's net worth and the change. */
import { computeMortgageBalance } from "@/lib/pure/debts/mortgage-balance";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";
import { balancesAsOf } from "./as-of-year";
import { computeHomeImpCumulative } from "./historical";
import { homeMarketValue, homeValueAtCostBasis } from "./home-value";
import { netWorthOf } from "./net-worth";
import { mortgageBalanceByYearFrom } from "./year-end-rows";

type YearEnd = {
  yearEndDate: string;
  cash: string;
  houseValue: string;
  otherAssets: string;
  otherLiabilities: string;
  mortgageBalance: string;
};

type ComparisonInputs = {
  mortgageLoans: (Parameters<typeof mortgageBalanceByYearFrom>[0][number] &
    Parameters<typeof homeMarketValue>[0][number])[];
  extraPayments: Parameters<typeof computeMortgageBalance>[1];
  homeImprovementItems: Parameters<typeof computeHomeImpCumulative>[0];
  yearEnds: YearEnd[];
  todayBalances: {
    cash: number;
    otherAssets: number;
    otherLiabilities: number;
  };
  useMarketValue: boolean;
  /** The request's instant, and its household day. */
  asOf: Date;
  today: string;
};

type SnapshotFigures = {
  total: number;
  byTaxType: Record<string, number>;
  snapshotDate: string;
};

/** The balances beside the investments at one date. All come from one day, so
 *  money that moved between them (a loan paid off from cash) counts once. */
function balancesAt(date: string, inputs: ComparisonInputs) {
  const { mortgageLoans, extraPayments, asOf } = inputs;
  const source = balancesAsOf(inputs.yearEnds, date, inputs.today);
  if (source === null)
    return {
      balancesFrom: null,
      homeValue: null,
      cash: null,
      otherAssets: null,
      mortgageBalance: null,
      otherLiabilities: null,
    };
  const home = (marketValue: number, year: number) =>
    inputs.useMarketValue
      ? marketValue
      : homeValueAtCostBasis(
          mortgageLoans,
          marketValue,
          computeHomeImpCumulative(inputs.homeImprovementItems, year),
        );
  if (source.from === "today")
    return {
      balancesFrom: source,
      ...inputs.todayBalances,
      homeValue: home(homeMarketValue(mortgageLoans), asOf.getFullYear()),
      mortgageBalance: computeMortgageBalance(
        mortgageLoans,
        extraPayments,
        asOf,
      ),
    };
  const { from, year, row } = source;
  const { mortgageBalanceByYear } = mortgageBalanceByYearFrom(
    mortgageLoans,
    [row],
    extraPayments,
    asOf,
  );
  return {
    balancesFrom: { from, year },
    homeValue: home(toNumber(row.houseValue), year),
    cash: toNumber(row.cash),
    otherAssets: toNumber(row.otherAssets),
    mortgageBalance:
      mortgageBalanceByYear.get(year) ?? toNumber(row.mortgageBalance),
    otherLiabilities: toNumber(row.otherLiabilities),
  };
}

/** Net worth at one date: the snapshot's investments and `balancesAt`. With no
 *  snapshot, the investments are not recorded. */
export function comparisonPoint(
  date: string,
  snapshot: SnapshotFigures | undefined,
  inputs: ComparisonInputs,
) {
  const balances = balancesAt(date, inputs);
  return {
    date,
    snapshotDate: snapshot?.snapshotDate ?? null,
    portfolioTotal: snapshot?.total ?? null,
    portfolioByTaxType: snapshot?.byTaxType ?? {},
    ...balances,
    netWorth:
      snapshot === undefined || balances.balancesFrom === null
        ? null
        : netWorthOf({
            ...balances,
            portfolioTotal: snapshot.total,
            houseValue: balances.homeValue,
          }),
  };
}

type ComparisonPoint = ReturnType<typeof comparisonPoint>;

const change = (from: number | null, to: number | null) =>
  from === null || to === null ? null : to - from;

/** A debt as an amount taken away; `0 -` keeps a $0 debt from reading -$0.00. */
const owed = (balance: number | null) =>
  balance === null ? null : 0 - balance;

/** The change between two dates: in net worth, per category, and in the
 *  portfolio per tax type. */
export function compareNetWorth(from: ComparisonPoint, to: ComparisonPoint) {
  const absoluteChange = change(from.netWorth, to.netWorth);
  const row = (label: string, read: (p: ComparisonPoint) => number | null) => ({
    label,
    from: read(from),
    to: read(to),
    delta: change(read(from), read(to)),
  });
  const taxTypes = new Set([
    ...Object.keys(from.portfolioByTaxType),
    ...Object.keys(to.portfolioByTaxType),
  ]);
  return {
    from,
    to,
    absoluteChange,
    percentChange:
      absoluteChange === null || from.netWorth === null
        ? null
        : safeDivide(absoluteChange, Math.abs(from.netWorth), 0),
    categories: [
      row("Investment Portfolio", (p) => p.portfolioTotal),
      row("Home Value", (p) => p.homeValue),
      row("Cash", (p) => p.cash),
      row("Other Assets", (p) => p.otherAssets),
      row("Mortgage", (p) => owed(p.mortgageBalance)),
      row("Other Liabilities", (p) => owed(p.otherLiabilities)),
    ],
    portfolioBreakdown: Array.from(taxTypes).map((taxType) =>
      row(taxType, (p) =>
        sumBy(
          Object.entries(p.portfolioByTaxType).filter(([t]) => t === taxType),
          ([, amount]) => amount,
        ),
      ),
    ),
  };
}
