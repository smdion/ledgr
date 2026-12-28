/** The comparison's Investments section: the household's year and each account's, from the
 *  Performance page's own summary. */
import { HALF_CENT } from "@/lib/constants";
import {
  PERF_CATEGORY_ALL,
  PERFORMANCE_TAB_LABEL,
} from "@/lib/config/display-labels";
import {
  flowsDifferSays,
  NO_INVESTMENT_YEARS,
  returnSays,
  snapshotDiffersSays,
  uncountedSays,
} from "@/lib/config/display-labels/year-compare-rows";
import { returnCapitalState } from "@/lib/pure/investments/return-capital";
import {
  accountsInYear,
  investmentRows,
  pairAccountRows,
  type PerformanceYear,
  type YearPair,
} from "@/lib/pure/investments/year-compare-investments";
import type { CompareSection } from "@/lib/pure/net-worth/year-compare";
import type { computePerformanceSummary } from "@/server/services/performance/summary";
import type { HistoricalRow } from "./net-worth";

type Summary = Awaited<ReturnType<typeof computePerformanceSummary>>;
type InvestmentRow = ReturnType<typeof investmentRows>[number]["name"];

const differ = (a: number | null, b: number) =>
  a === null || Math.abs(a - b) >= HALF_CENT;
const ALL_ACCOUNTS = PERFORMANCE_TAB_LABEL[PERF_CATEGORY_ALL] ?? "";

/** Where the year's household figures and Net Worth's part, and why. */
function apartFrom(
  row: HistoricalRow,
  household: PerformanceYear,
  typed: boolean,
): string[] {
  const { year, snapshotDate, perfLastUpdated } = row;
  const flows =
    typed &&
    (differ(row.perfContributions, household.totalContributions) ||
      differ(row.perfGainLoss, household.yearlyGainLoss));
  return [
    ...(flows ? [flowsDifferSays(year)] : []),
    ...(snapshotDate && differ(row.portfolioTotal, household.endingBalance)
      ? [snapshotDiffersSays(year, snapshotDate, perfLastUpdated)]
      : []),
  ];
}

/** Why a year's return is missing or can't be relied on; nothing for a year with no activity. */
function returnNote(year: number, of: string, row: PerformanceYear): string[] {
  const state = returnCapitalState(row);
  if (state === "measured") return [];
  if (state === "zeroCapital" && row.yearlyGainLoss === 0) return [];
  return [returnSays(year, of, state)];
}

const holdsMoney = (row: PerformanceYear | null) =>
  row !== null &&
  [
    row.beginningBalance,
    row.totalContributions,
    row.yearlyGainLoss,
    row.endingBalance,
    row.distributions,
    row.rollovers,
    row.fees,
  ].some((amount) => amount !== 0);

/** `years` are Historical's rows: a year it has no record of shows no figure here either. An
 *  `untyped` year shows its balances only. */
export function investmentsSection(
  years: YearPair<HistoricalRow>,
  { annualRows, accountRows, notes }: Summary,
  untyped: ReadonlySet<number>,
): CompareSection<InvestmentRow> {
  const isUntyped = (row: HistoricalRow | null) =>
    row !== null && untyped.has(row.year);
  const balancesOnly = {
    earlier: isUntyped(years.earlier),
    later: isUntyped(years.later),
  };
  const shown = [years.earlier, years.later].filter((r) => r !== null);
  const householdIn = (row: HistoricalRow | null) =>
    annualRows.find(
      (r) => r.year === row?.year && r.category === PERF_CATEGORY_ALL,
    ) ?? null;
  const household = {
    earlier: householdIn(years.earlier),
    later: householdIn(years.later),
  };
  const accounts = pairAccountRows(
    accountsInYear(accountRows, years.earlier?.year),
    accountsInYear(accountRows, years.later?.year),
  ).filter(({ earlier, later }) => holdsMoney(earlier) || holdsMoney(later));

  return {
    title: "Investments",
    rows: investmentRows(household, balancesOnly),
    groups: accounts.map(({ earlier, later }) => ({
      id: `${earlier?.id ?? ""}-${later?.id ?? ""}`,
      // The later year's name for it: `accountDisplayName`'s, from the summary.
      title: (later ?? earlier)!.accountLabel,
      rows: investmentRows({ earlier, later }, balancesOnly),
    })),
    notes: [
      ...notes,
      ...annualRows
        .filter(
          (r) =>
            r.uncountedByAccounts && shown.some(({ year }) => year === r.year),
        )
        .map((r) => uncountedSays(r.year, r.category)),
    ],
    // Two accounts can share a name, and so a line.
    about: [
      ...new Set([
        ...(household.earlier || household.later ? [] : [NO_INVESTMENT_YEARS]),
        ...shown.flatMap((row) => {
          const figures = householdIn(row);
          return figures
            ? [
                ...apartFrom(row, figures, !isUntyped(row)),
                ...returnNote(row.year, ALL_ACCOUNTS, figures),
              ]
            : [];
        }),
        ...accounts.flatMap(({ earlier, later }) =>
          [earlier, later].flatMap((r) =>
            r ? returnNote(r.year, r.accountLabel, r) : [],
          ),
        ),
      ]),
    ],
  };
}
