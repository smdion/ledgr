/** The net worth reading: each year end's net worth and its change, and one year's every part. */
import { z } from "zod/v4";
import { planYear } from "@/lib/utils/plan-year";
import type { Dollars, Missing } from "@/lib/pure/readings/reading-state";
import {
  NET_WORTH_MEANINGS as M,
  NO_SUCH_YEAR,
} from "@/server/readings/meanings/net-worth";
import type { Meaning } from "@/server/tools/figures";
import {
  inDollarYear,
  type Answer,
  type EnvelopeParts,
  type FigureBuilder,
  type FigureId,
  type FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";

const SHOWN_ON = { page: "Trends", card: "Year-over-Year History" };

const SCOPE =
  "Everything owned and owed: every account (Retirement and Portfolio), cash, the home, other assets and debts";
const spec = (meaning: Meaning): FigureSpec => ({
  meaning,
  basis: "recorded",
  scope: SCOPE,
});
const SPECS = {
  year: spec(M.year),
  netWorth: spec(M.netWorth),
  change: spec(M.change),
  changePercent: spec(M.changePercent),
  changeToLatest: spec(M.changeToLatest),
  snapshotDate: spec(M.snapshotDate),
  totalAssets: spec(M.totalAssets),
  totalLiabilities: spec(M.totalLiabilities),
  allAccounts: spec(M.allAccounts),
  cash: spec(M.cash),
  homeValue: spec(M.homeValue),
  mortgageBalance: spec(M.mortgageBalance),
  otherAssets: spec(M.otherAssets),
  otherLiabilities: spec(M.otherLiabilities),
  grossIncome: spec(M.grossIncome),
  taxesPaid: spec(M.taxesPaid),
};

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = {
  years: {
    year: number;
    isCurrent: boolean;
    snapshotDate: string | null;
    netWorth: number;
    change: number | null;
    changePercent: number | null;
    changeToLatest: number;
    totalAssets: number;
    totalLiabilities: number;
    portfolioTotal: number;
    cash: number;
    cashEntered: boolean;
    houseValue: number;
    mortgageBalance: number;
    otherAssets: number;
    otherLiabilities: number;
    grossIncome: number | null;
    taxesPaid: number | null;
  }[];
  /** Each loan the calculated mortgage balances leave out. */
  notes: string[];
  /** Each job whose pay this year's gross income leaves out. */
  payNotes: string[];
  askedYear: number | null;
  detailYear: number | null;
};

type Year = Reading["years"][number];

/** The headline of every year, oldest first: the year itself, its net worth and its change. */
function headlines(years: readonly Year[], f: F): FigureId[] {
  return [...years]
    .sort((a, b) => a.year - b.year)
    .flatMap((y) => {
      const own = {
        row: ledgr(String(y.year)),
        dollars: dollarsOf(y),
        period: balanceAt(y),
      };
      return [
        f.year("year", planYear(y.year, []), own.row),
        f.money("netWorth", y.netWorth, own),
        ...(y.change === null
          ? []
          : [
              f.money("change", y.change, {
                ...own,
                period: inDollarYear(
                  y.isCurrent ? `in ${y.year} so far` : `in ${y.year}`,
                ),
              }),
            ]),
        ...(y.changePercent === null
          ? []
          : [f.change("changePercent", y.changePercent, { row: own.row })]),
        f.money("changeToLatest", y.changeToLatest, {
          ...own,
          period: inDollarYear(`from ${y.year} to the latest year`),
        }),
        ...(y.taxesPaid === null
          ? []
          : [
              f.money("taxesPaid", y.taxesPaid, {
                ...own,
                period: inDollarYear(`for ${y.year}`),
              }),
            ]),
        ...(y.isCurrent && y.snapshotDate
          ? [f.date("snapshotDate", y.snapshotDate, { row: own.row })]
          : []),
      ];
    });
}

const dollarsOf = (y: Year): Dollars => ({ yearOf: y.year });

/** When a year's balance stands: the current year isn't at its end yet. */
const balanceAt = (y: Year) =>
  inDollarYear(
    y.isCurrent ? `as it stands in ${y.year}` : `at the end of ${y.year}`,
  );

/** One year's every part. */
function detail(y: Year, f: F): FigureId[] {
  const own = {
    row: ledgr(String(y.year)),
    dollars: dollarsOf(y),
    period: balanceAt(y),
  };
  const money = (name: keyof typeof SPECS, value: number) =>
    f.money(name, value, own);
  return [
    money("totalAssets", y.totalAssets),
    money("totalLiabilities", y.totalLiabilities),
    money("allAccounts", y.portfolioTotal),
    ...(y.cashEntered ? [money("cash", y.cash)] : []),
    money("homeValue", y.houseValue),
    money("mortgageBalance", y.mortgageBalance),
    money("otherAssets", y.otherAssets),
    money("otherLiabilities", y.otherLiabilities),
    ...(y.grossIncome === null
      ? []
      : [
          f.money("grossIncome", y.grossIncome, {
            ...own,
            period: inDollarYear(`for ${y.year}`),
          }),
        ]),
  ];
}

function missingOf(r: Reading): Missing<LedgrText>[] {
  if (r.years.length === 0)
    return [
      {
        key: "history",
        label: ledgr("Year-end history"),
        status: "notEntered",
        says: ledgr("No year has a recorded net worth yet."),
        enterOn: {
          page: ledgr("Portfolio"),
          card: ledgr("Portfolio Snapshots"),
        },
      },
    ];
  const historical = {
    page: ledgr("Historical"),
    card: ledgr("Year-End History"),
  };
  // A year's taxes are entered on the Historical page; the current year's after it is finalized.
  const unrecorded = r.years
    .filter((y) => y.taxesPaid === null)
    .sort((a, b) => a.year - b.year)
    .map((y): Missing<LedgrText> => ({
      key: "taxesPaid",
      label: ledgr(`Taxes paid in ${y.year}`),
      status: "notEntered",
      says: ledgr(
        y.isCurrent
          ? `Taxes paid in ${y.year} aren't recorded until the year is finalized.`
          : `Taxes paid in ${y.year} aren't recorded; the Historical page enters them.`,
      ),
      enterOn: historical,
    }));
  // Gross income is a part of the year sent in full, so only that year's can be missing.
  const noIncome = r.years
    .filter((y) => y.year === r.detailYear && y.grossIncome === null)
    .map((y): Missing<LedgrText> => ({
      key: "grossIncome",
      label: ledgr(`Gross income in ${y.year}`),
      status: "notEntered",
      says: ledgr(
        `Gross income in ${y.year} isn't recorded; the Historical page enters it.`,
      ),
      enterOn: historical,
    }));
  return [
    ...unrecorded,
    ...noIncome,
    ...(r.detailYear === null
      ? [
          {
            key: "year",
            label: ledgr("The year asked for"),
            status: "unavailable" as const,
            says: ledgr(NO_SUCH_YEAR),
            enterOn: historical,
          },
        ]
      : []),
  ];
}

function netWorthParts(r: Reading, f: F): EnvelopeParts {
  const chosen = r.years.find((y) => y.year === r.detailYear);
  const figures = [
    ...headlines(r.years, f),
    ...(chosen ? detail(chosen, f) : []),
  ];
  const answers: Answer[] =
    figures.length === 0 ? [] : [{ basis: "recorded", leads: true, figures }];
  return {
    asOf: null,
    scope: ledgr(SCOPE),
    answers,
    missing: missingOf(r),
    notes: [...r.notes, ...r.payNotes],
  };
}

export const netWorthHistory = defineReading({
  key: "netWorthHistory",
  procedure: "projection.readings.getNetWorthHistory",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "net_worth_history",
    answers:
      "Call this for net worth and how it changed: every year end's net worth, its change in dollars and percent, and for one year (the latest unless `year` is given) its assets, liabilities, all accounts, cash, home and mortgage, gross income and taxes paid; the current year as of its latest snapshot. Each figure's `row` is its year.",
    notFor:
      "It doesn't give the emergency fund or cash to reach in an emergency: emergency_fund does.",
    input: z.strictObject({ year: z.int().min(1900).max(9999).optional() }),
    args: (input) =>
      input.year === undefined ? undefined : { year: input.year },
  },
  read: () => ({ now: new Date(0) }),
  envelope: netWorthParts,
});
