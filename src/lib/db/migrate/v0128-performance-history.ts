/** The Performance history tag, live and on restore: what the stored yearly totals hold that no
 *  account's record does becomes history rows, each finalized year gets its close record, and the
 *  old totals are copied to a table that nothing
 *  but this converter's gate reads. */
// No import from migration-converters.ts, which registers this one.
import {
  performanceTotals,
  type HistoryYear,
  type LifetimeTotals,
  type YearFigures,
} from "../../pure/investments/performance-totals";
import { ConverterRefusal } from "./converter-refusal";
import { asBool, isEmpty, type Row } from "./converter-rows";
import {
  differences,
  historyFor,
  shownTotals,
  withoutEmpty,
  type StoredRecords,
} from "./v0128-history-rows";
import { rowsOf } from "./v0112-retirement-one-source";

export const PERFORMANCE_HISTORY_TAG = "0021_v0128_performance_history";

const TOTALS = "annual_performance";
const RECORDS = "account_performance";
const ACCOUNTS = "performance_accounts";
const HISTORY = "performance_history";
const CLOSES = "year_close_records";
const KEPT = "annual_performance_before_bridge";
const REFUSAL = "totalWouldMove";

const FIGURE_COLUMNS: Record<keyof YearFigures, string> = {
  beginningBalance: "beginning_balance",
  totalContributions: "total_contributions",
  yearlyGainLoss: "yearly_gain_loss",
  endingBalance: "ending_balance",
  employerContributions: "employer_contributions",
  distributions: "distributions",
  fees: "fees",
  rollovers: "rollovers",
};
const LIFETIME_COLUMNS: Record<keyof LifetimeTotals, string> = {
  lifetimeGains: "lifetime_gains",
  lifetimeContributions: "lifetime_contributions",
  lifetimeMatch: "lifetime_match",
};

/** A stored amount as text; one an older backup has no column for is $0, the column's default. */
const amount = (row: Row, column: string) =>
  isEmpty(row[column]) ? "0" : String(row[column]);
const figures = (row: Row) => ({
  beginningBalance: amount(row, FIGURE_COLUMNS.beginningBalance),
  totalContributions: amount(row, FIGURE_COLUMNS.totalContributions),
  yearlyGainLoss: amount(row, FIGURE_COLUMNS.yearlyGainLoss),
  endingBalance: amount(row, FIGURE_COLUMNS.endingBalance),
  employerContributions: amount(row, FIGURE_COLUMNS.employerContributions),
  distributions: amount(row, FIGURE_COLUMNS.distributions),
  fees: amount(row, FIGURE_COLUMNS.fees),
  rollovers: amount(row, FIGURE_COLUMNS.rollovers),
});
const typedReturn = (row: Row) =>
  isEmpty(row["annual_return_pct"]) ? null : String(row["annual_return_pct"]);

const totalsRow = (row: Row) => ({
  id: Number(row["id"]),
  year: Number(row["year"]),
  category: String(row["category"]),
  ...figures(row),
  annualReturnPct: typedReturn(row),
  lifetimeGains: amount(row, LIFETIME_COLUMNS.lifetimeGains),
  lifetimeContributions: amount(row, LIFETIME_COLUMNS.lifetimeContributions),
  lifetimeMatch: amount(row, LIFETIME_COLUMNS.lifetimeMatch),
  isFinalized: asBool(row["is_finalized"]) === true,
});

/** The accounts' records. One whose account is gone isn't counted, as on the page. */
const recordRows = (rows: readonly Row[], accountIds: ReadonlySet<number>) =>
  rows.flatMap((row): StoredRecords[number][] => {
    const accountId = row["performance_account_id"];
    if (isEmpty(accountId) || !accountIds.has(Number(accountId))) return [];
    return [
      {
        id: Number(row["id"]),
        year: Number(row["year"]),
        performanceAccountId: Number(accountId),
        institution: String(row["institution"]),
        accountLabel: String(row["account_label"]),
        parentCategory: String(row["parent_category"]),
        ...figures(row),
      },
    ];
  });

/** A history row as its table holds it. */
function historyColumns(h: HistoryYear): Row {
  const text = (columns: Record<string, string>, from: Row) =>
    Object.fromEntries(
      Object.entries(columns).map(([field, column]) => [
        column,
        Number(from[field]).toFixed(2),
      ]),
    );
  return {
    year: h.year,
    category: h.category,
    ...text(FIGURE_COLUMNS, h),
    ...text(LIFETIME_COLUMNS, h),
    annual_return_pct:
      h.annualReturnPct === null ? null : h.annualReturnPct.toFixed(6),
  };
}

const historyRow = (row: Row): HistoryYear => ({
  year: Number(row["year"]),
  category: String(row["category"]),
  beginningBalance: Number(row[FIGURE_COLUMNS.beginningBalance]),
  totalContributions: Number(row[FIGURE_COLUMNS.totalContributions]),
  yearlyGainLoss: Number(row[FIGURE_COLUMNS.yearlyGainLoss]),
  endingBalance: Number(row[FIGURE_COLUMNS.endingBalance]),
  employerContributions: Number(row[FIGURE_COLUMNS.employerContributions]),
  distributions: Number(row[FIGURE_COLUMNS.distributions]),
  fees: Number(row[FIGURE_COLUMNS.fees]),
  rollovers: Number(row[FIGURE_COLUMNS.rollovers]),
  lifetimeGains: Number(row[LIFETIME_COLUMNS.lifetimeGains]),
  lifetimeContributions: Number(row[LIFETIME_COLUMNS.lifetimeContributions]),
  lifetimeMatch: Number(row[LIFETIME_COLUMNS.lifetimeMatch]),
  annualReturnPct: isEmpty(row["annual_return_pct"])
    ? null
    : Number(row["annual_return_pct"]),
});

/** An old total as the kept table holds it: only its own columns, for an older backup's row carries
 *  ones since dropped. */
const keptColumns = (row: Row): Row => ({
  year: row["year"],
  category: row["category"],
  ...Object.fromEntries(
    [...Object.values(FIGURE_COLUMNS), ...Object.values(LIFETIME_COLUMNS)].map(
      (column) => [column, isEmpty(row[column]) ? "0" : row[column]],
    ),
  ),
  annual_return_pct: row["annual_return_pct"] ?? null,
  is_current_year: asBool(row["is_current_year"]) === true,
  is_finalized: asBool(row["is_finalized"]) === true,
});

// Gated on its own two tables holding no row: a replay writes nothing.
export const PERFORMANCE_HISTORY_CONVERTER = {
  tables: [TOTALS, RECORDS, ACCOUNTS, HISTORY, CLOSES, KEPT],
  runs: "afterSql",
  rowCounts: { grows: [HISTORY, CLOSES, KEPT] },
  refusals: {
    [REFUSAL]: {
      problem:
        "Ledgr now adds up each account's yearly records, and for some years a Performance total would change",
      upgradeFix:
        "Start the previous Ledgr image (safe: nothing was committed) and report this message with its row numbers. There is nothing for you to correct in Ledgr.",
      restoreFix:
        "Keep the backup, use the Ledgr version that made it, and report this message with its row numbers. There is nothing for you to correct in Ledgr.",
    },
  },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const old = rowsOf(tables, TOTALS);
    const hasRun = [HISTORY, KEPT].some((t) => rowsOf(tables, t).length > 0);
    if (hasRun || old.length === 0) return { updates: [], notes: [] };

    const masters = rowsOf(tables, ACCOUNTS).map((a) => ({
      id: Number(a["id"]),
      accountType: isEmpty(a["account_type"])
        ? null
        : String(a["account_type"]),
      parentCategory: String(a["parent_category"]),
    }));
    const stored = recordRows(
      rowsOf(tables, RECORDS),
      new Set(masters.map((m) => m.id)),
    );
    const { shown, unsplitYears, records, accounts } = shownTotals(
      old.map(totalsRow),
      stored,
      masters,
    );
    const kept = withoutEmpty(shown, records);
    const history = historyFor(kept, { records, accounts }).map(historyColumns);

    // The rows as they will be stored must give the same totals, by the page's next calculation.
    const after = performanceTotals({
      records,
      history: history.map(historyRow),
      accounts,
    });
    const unsplit = (years: typeof unsplitYears) =>
      new Set(years.map((y) => `${y.year} ${y.reason}`));
    const [before, now] = [unsplit(unsplitYears), unsplit(after.unsplitYears)];
    const moved = new Set([
      ...differences(kept, withoutEmpty(after.rows, records)).map(
        (d) => d.year,
      ),
      ...[...before.symmetricDifference(now)].map((y) => Number.parseInt(y)),
    ]);
    if (moved.size > 0) {
      const ofMoved = (rows: readonly Row[]) =>
        rows
          .filter((r) => moved.has(Number(r["year"])))
          .map((r) => Number(r["id"]));
      throw new ConverterRefusal(REFUSAL, {
        [TOTALS]: ofMoved(old),
        [RECORDS]: ofMoved(rowsOf(tables, RECORDS)),
      });
    }
    // A closed year is one with a close record. Nothing says what an earlier close would have
    // recorded, or on which day.
    const recorded = new Set(
      rowsOf(tables, CLOSES).map((row) => Number(row["year"])),
    );
    const closes = [
      ...new Set(
        old.filter((r) => asBool(r["is_finalized"])).map((r) => r["year"]),
      ),
    ]
      .map(Number)
      .filter((year) => !recorded.has(year))
      .sort((a, b) => a - b);
    return {
      updates: [],
      inserts: [
        ...history.map((row) => ({ table: HISTORY, row })),
        ...closes.map((year) => ({
          table: CLOSES,
          row: { year, recorded_on: null, record: null },
        })),
        ...old.map((row) => ({ table: KEPT, row: keptColumns(row) })),
      ],
      notes: [
        `performance totals: ${old.length} yearly rows kept, ${history.length} history rows and ${closes.length} close records made`,
      ],
    };
  },
} as const;
