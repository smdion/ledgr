/**
 * Two years' spending side by side, from the budget app's transactions. Lines count as the
 * Expenses page counts them (`categorySpend`). A year the app doesn't hold is null, never $0.
 */
import type { BudgetApiService } from "@/lib/config/budget-apps";
import {
  spendYearLabel,
  YEAR_SPENDING_WORDS as SAYS,
  type SpendGap,
  type SpendMonths,
} from "@/lib/config/display-labels/year-compare-spending";
import type { CompareRow } from "@/lib/pure/net-worth/year-compare";
import {
  bySide,
  SIDES,
  spendWindow,
  type BySide,
  type SpendHistory,
} from "./spend-window";
import {
  biggestMovers,
  merchantRows,
  monthRows,
  spendIn,
  spendRow,
} from "./year-spend-rows";

export type YearSpendingReading = {
  status: "compared" | "noBudgetApp" | "notSynced" | "noYear";
  service: BudgetApiService | null;
  sentence: string;
  notes: string[];
  spending: {
    /** Each year's column heading, with the months it counts. */
    columns: BySide<string>;
    total: CompareRow;
    /** Largest in the later year first. */
    categories: CompareRow[];
    /** The categories that changed most, up or down. */
    movers: CompareRow[];
    /** Each month compared. */
    months: CompareRow[];
    /** The payees with the most spent. The page shows them; the chat is never sent a payee. */
    merchants: CompareRow[];
  } | null;
};

/** The reading with nothing to compare: no budget app, or one not synced yet. */
export const noYearSpending = (
  service: BudgetApiService | null,
): YearSpendingReading => ({
  status: service ? "notSynced" : "noBudgetApp",
  service,
  sentence: service ? SAYS.notSynced(service) : SAYS.noBudgetApp,
  notes: [],
  spending: null,
});

export function yearSpendingOf(
  h: SpendHistory,
  thisYear: number,
): YearSpendingReading {
  const { service, years } = h;
  const { read, held, startsLate } = spendWindow(h);
  const monthsOf = (is: SpendMonths | SpendGap) =>
    typeof is === "string" ? null : is;
  const months = bySide((side) => monthsOf(held[side]));
  const gapNotes = SIDES.flatMap((side) => {
    const is = held[side];
    const year = years[side];
    return typeof is === "string" ? [SAYS.noSpending(service, year, is)] : [];
  });
  if (!months.earlier && !months.later)
    return {
      ...noYearSpending(service),
      status: "noYear",
      sentence: SAYS.noYear(service),
      notes: gapNotes,
    };

  const counted = { ...h, read, months };
  const { categories, total } = spendIn(counted);
  // categorySpend orders by the later year; with only the earlier one held, by that one.
  const ordered = months.later
    ? categories
    : categories.toSorted((a, b) => Math.abs(b.prior) - Math.abs(a.prior));
  const rows = ordered.map((c) => spendRow(counted, c.id, c.name, c));
  const columns = bySide((side) =>
    spendYearLabel({
      year: years[side],
      soFar: years[side] === thisYear,
      months: months[side],
    }),
  );
  return {
    status: "compared",
    service,
    sentence: SAYS.compared(service, columns),
    notes: [
      SAYS.counted(service, h.cached.through),
      ...(startsLate ? [SAYS.startsLate(service, startsLate)] : []),
      ...gapNotes,
    ],
    spending: {
      columns,
      total: spendRow(counted, "total", "Total", total),
      categories: rows,
      movers: biggestMovers(rows),
      months: monthRows(counted),
      merchants: merchantRows(counted),
    },
  };
}
