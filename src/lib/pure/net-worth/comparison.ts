/** Net worth at two dates, and the change between them. A figure not recorded
 *  by a date is null there, and so are that date's net worth and the change. */
import { computeMortgageBalance } from "@/lib/pure/debts/mortgage-balance";
import { calendarYear } from "@/lib/utils/date";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";
import { balancesAsOf } from "./as-of-year";
import { computeHomeImpCumulative } from "./historical";
import { homeMarketValue, homeValueAtCostBasis, type Home } from "./home-value";
import { linkedBalancesOn, type LinkedAccounts } from "./linked-balances";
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
  home: Home | null;
  mortgageLoans: Parameters<typeof mortgageBalanceByYearFrom>[0];
  extraPayments: Parameters<typeof computeMortgageBalance>[1];
  homeImprovementItems: Parameters<typeof computeHomeImpCumulative>[0];
  yearEnds: YearEnd[];
  todayBalances: {
    cash: number;
    otherAssets: number;
    otherLiabilities: number;
  };
  /** The budget app's stored history; null with no app, or before its sync. */
  linked: LinkedAccounts | null;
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

/** The balances beside the investments: today's, the snapshot day's from the
 *  budget app, or the last year-end's. Cash and debts share one day, so a loan
 *  paid from cash counts once; `daysDiffer`: some aren't from the snapshot's. */
function balancesAt(
  date: string,
  snapshotDate: string | undefined,
  inputs: ComparisonInputs,
) {
  const { mortgageLoans, extraPayments, asOf } = inputs;
  const source = balancesAsOf(inputs.yearEnds, date, inputs.today);
  const isFromAnotherDay = (day: string) =>
    snapshotDate !== undefined && snapshotDate !== day;
  if (source === null)
    return {
      balancesFrom: null,
      daysDiffer: false,
      homeValue: null,
      cash: null,
      otherAssets: null,
      mortgageBalance: null,
      otherLiabilities: null,
    };
  const homeValue = (marketValue: number, year: number) =>
    inputs.useMarketValue
      ? marketValue
      : homeValueAtCostBasis(
          inputs.home,
          marketValue,
          computeHomeImpCumulative(inputs.homeImprovementItems, year),
        );
  if (source.from === "today")
    return {
      balancesFrom: source,
      daysDiffer: isFromAnotherDay(inputs.today),
      ...inputs.todayBalances,
      homeValue: homeValue(homeMarketValue(inputs.home), asOf.getFullYear()),
      mortgageBalance: computeMortgageBalance(
        mortgageLoans,
        extraPayments,
        asOf,
      ),
    };
  const { from, year, row } = source;
  // A year-end's own day keeps its recorded row, as the year-end history shows it.
  const isYearEndDay =
    row.yearEndDate === date || row.yearEndDate === snapshotDate;
  if (inputs.linked && snapshotDate !== undefined && !isYearEndDay) {
    const onDay = linkedBalancesOn(
      inputs.linked,
      {
        home: inputs.home,
        mortgageLoans,
        extraPayments,
        todayOtherAssets: inputs.todayBalances.otherAssets,
        today: inputs.today,
      },
      row,
      snapshotDate,
    );
    if (onDay) {
      const { home: homeOnDay, yearEndParts, ...balances } = onDay;
      return {
        balancesFrom: {
          from: "budgetApp" as const,
          day: snapshotDate,
          year,
          yearEndParts,
        },
        daysDiffer: yearEndParts.length > 0,
        ...balances,
        homeValue: homeValue(
          homeOnDay.value,
          homeOnDay.isLinked ? calendarYear(snapshotDate) : year,
        ),
      };
    }
  }
  const { mortgageBalanceByYear } = mortgageBalanceByYearFrom(
    mortgageLoans,
    [row],
    extraPayments,
    asOf,
  );
  return {
    balancesFrom: { from, year },
    daysDiffer: isFromAnotherDay(row.yearEndDate),
    homeValue: homeValue(toNumber(row.houseValue), year),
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
  const balances = balancesAt(date, snapshot?.snapshotDate, inputs);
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
      row("Investments", (p) => p.portfolioTotal),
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
