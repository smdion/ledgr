/** The comparison's Net Worth section: each year end's net worth, from Historical's own row, what
 *  moved it during that year, and the mortgage. */
import {
  MORTGAGE_FROM_SCHEDULE,
  mortgageSourceSays,
  noFlowsSays,
  notClosedSays,
  YEAR_COMPARE_ROWS as ROWS,
  type MortgageSource,
} from "@/lib/config/display-labels/year-compare-rows";
import { mortgageYear } from "@/lib/pure/debts/mortgage-year";
import {
  compareMoney,
  compareSigned,
  type CompareSection,
} from "@/lib/pure/net-worth/year-compare";
import { yearDrivers } from "@/lib/pure/net-worth/year-drivers";
import type { YearEndRow } from "@/lib/pure/net-worth/year-end-rows";
import type { buildYearEnd } from "@/server/services/net-worth/year-end-history";

/** Historical's row of a year. */
export type HistoricalRow = Omit<YearEndRow, "combinedAgi"> & {
  combinedAgi: number | null;
  notClosed?: true;
};
export type YearEnd = Awaited<ReturnType<typeof buildYearEnd>>;
type NetWorthRow =
  | "netWorth"
  | keyof ReturnType<typeof yearDrivers>
  | "mortgageBalance"
  | "mortgageInterest";

/** A year's scheduled interest, and where its mortgage balance comes from (null: none owed). */
function mortgageOf(
  row: HistoricalRow,
  { mortgageLoans, extraPayments, stored }: YearEnd["inputs"],
  asOf: Date,
): { interest: number | null; source: MortgageSource | null } {
  const { interest, liveBalance } = mortgageYear(mortgageLoans, extraPayments, {
    year: row.year,
    inProgress: row.isCurrent,
    asOf,
  });
  if (row.mortgageBalance === 0) return { interest, source: null };
  const fromLoans =
    row.isCurrent || row.notClosed
      ? mortgageLoans.length > 0
      : stored.mortgageBalanceByYear.has(row.year);
  if (!fromLoans) return { interest, source: "stored" };
  return { interest, source: liveBalance ? "live" : "schedule" };
}

/** `rows` are every year Historical shows; `earlier` and `later` the two compared, null for a
 *  year with no record. A year's drivers read the year just before it, shown or not. */
export function netWorthSection(
  { earlier, later }: Record<"earlier" | "later", HistoricalRow | null>,
  rows: readonly HistoricalRow[],
  yearEnd: YearEnd,
  asOf: Date,
): CompareSection<NetWorthRow> {
  const read = (row: HistoricalRow) => {
    const before = rows.find((r) => r.year === row.year - 1) ?? null;
    return { row, before, drivers: yearDrivers(row, before) };
  };
  const years = {
    earlier: earlier && read(earlier),
    later: later && read(later),
  };
  type Read = ReturnType<typeof read>;
  const both = <T>(of: (y: Read) => T) => ({
    earlier: years.earlier && of(years.earlier),
    later: years.later && of(years.later),
  });
  const driver = (name: keyof Read["drivers"]) =>
    compareSigned(
      name,
      ROWS[name],
      both((y) => y.drivers[name]),
    );

  // Every year end the figures read, oldest first, once each.
  const shown = [years.earlier, years.later].filter((y) => y !== null);
  const ends = [
    ...new Set(shown.flatMap((y) => (y.before ? [y.before, y.row] : [y.row]))),
  ];
  const mortgages = new Map(
    ends.map((r) => [r.year, mortgageOf(r, yearEnd.inputs, asOf)]),
  );
  const sources = Map.groupBy(
    ends.map((r) => r.year),
    (year) => mortgages.get(year)!.source,
  );
  sources.delete(null);
  const allFromSchedule = sources.size === 1 && sources.has("schedule");
  const holds = (of: (r: HistoricalRow) => number) =>
    ends.some((r) => of(r) !== 0);
  const interest = both((y) => mortgages.get(y.row.year)!.interest);

  return {
    title: "Net Worth",
    rows: [
      compareMoney(
        "netWorth",
        ROWS.netWorth,
        both((y) => y.row.netWorth),
      ),
      driver("yearChange"),
      driver("saved"),
      driver("gains"),
      ...(holds((r) => r.mortgageBalance) || holds((r) => r.otherLiabilities)
        ? [driver("debtPaidDown")]
        : []),
      ...(holds((r) => r.houseValue) ? [driver("homeValueChange")] : []),
      driver("everythingElse"),
      ...(holds((r) => r.mortgageBalance)
        ? [
            compareMoney(
              "mortgageBalance",
              allFromSchedule ? MORTGAGE_FROM_SCHEDULE : ROWS.mortgageBalance,
              both((y) => y.row.mortgageBalance),
            ),
          ]
        : []),
      ...(interest.earlier || interest.later
        ? [compareMoney("mortgageInterest", ROWS.mortgageInterest, interest)]
        : []),
    ],
    notes: yearEnd.notes,
    about: [
      ...ends.flatMap((r) => (r.notClosed ? [notClosedSays(r.year)] : [])),
      // Two ways of finding the balance: the gap between them reads as debt paid down.
      ...(allFromSchedule
        ? []
        : [...sources].flatMap(([source, of]) =>
            source ? [mortgageSourceSays(of, source)] : [],
          )),
      ...shown.flatMap(({ row, before }) =>
        before && row.perfContributions === null ? [noFlowsSays(row.year)] : [],
      ),
    ],
  };
}
