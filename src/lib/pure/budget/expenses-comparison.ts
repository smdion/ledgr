/**
 * The Year-over-Year Comparison reading: spending per budget category in a period and the same
 * months a year before, from the synced transactions, or why there is nothing to compare.
 */
import { EXPENSES_COMPARISON_SENTENCES as SAYS } from "@/lib/config/display-labels/expenses-comparison";
import type { BudgetApiService } from "@/lib/config/budget-apps";
import type { CalendarDate } from "@/lib/utils/calendar-date";
import { categorySpend, type SpendCategoryGroup } from "./category-spend";
import type { ComparisonPeriods } from "./comparison-periods";
import type { SyncedTransaction } from "./transaction-lines";

type Verdict =
  "compared" | "nothingSpent" | "notCovered" | "noBudgetApp" | "notSynced";

/** Money out as a positive amount: a net refund reads below zero, and none reads 0 (never −0). */
const moneyOut = (net: number) => 0 - net;

type Category = {
  id: string;
  name: string;
  /** Spent this period and in the same months a year before, money out positive. */
  spent: number;
  spentBefore: number;
  spentMore: number;
  spentMorePercent: number | null;
};

export type ExpensesComparisonReading = {
  topic: "expensesComparison";
  /** The synced transactions, or none to read. */
  leads: "cached" | "none";
  verdict: { kind: Verdict };
  when: null;
  sentence: string;
  /** The budget app read; null with none connected. */
  service: BudgetApiService | null;
  periods: ComparisonPeriods;
  /** The first day the synced transactions cover, and the sync day; null with none synced. */
  from: CalendarDate | null;
  through: CalendarDate | null;
  /** Largest amount this period first, a net refund by its size; empty unless compared. */
  categories: Category[];
  total: { spent: number; spentBefore: number } | null;
};

/** The synced transactions from `from`, read on `through`. */
export type Compared = {
  service: BudgetApiService;
  periods: ComparisonPeriods;
  groups: readonly SpendCategoryGroup[];
  excludedNames: ReadonlySet<string>;
  cached: {
    transactions: readonly SyncedTransaction[];
    from: CalendarDate;
    through: CalendarDate;
  };
};

const absent = (
  kind: Verdict,
  sentence: string,
  service: BudgetApiService | null,
  periods: ComparisonPeriods,
  synced: { from: CalendarDate; through: CalendarDate } | null = null,
): ExpensesComparisonReading => ({
  topic: "expensesComparison",
  leads: "none",
  verdict: { kind },
  when: null,
  sentence,
  service,
  periods,
  from: synced?.from ?? null,
  through: synced?.through ?? null,
  categories: [],
  total: null,
});

/** The reading: no budget app, one not synced, synced days that miss a period's start, or
 *  each category's spending in both periods (the page's table and the chat's answer). */
export function expensesComparisonReadingOf(
  input:
    | { service: null; periods: ComparisonPeriods }
    | { service: BudgetApiService; periods: ComparisonPeriods; cached: null }
    | Compared,
): ExpensesComparisonReading {
  const { service, periods } = input;
  if (service === null)
    return absent("noBudgetApp", SAYS.noBudgetApp, null, periods);
  if (input.cached === null)
    return absent("notSynced", SAYS.notSynced(service), service, periods);
  const { from, through } = input.cached;
  // A period that starts outside the synced days has no data: missing, never $0.
  if (periods.current.start > through || periods.prior.start < from)
    return absent(
      "notCovered",
      SAYS.notCovered({ service, periods, from, through }),
      service,
      periods,
      { from, through },
    );
  const { categories, total } = categorySpend(
    input.cached.transactions,
    periods,
    input.groups,
    input.excludedNames,
  );
  const spent = categories.length > 0;
  return {
    topic: "expensesComparison",
    leads: "cached",
    verdict: { kind: spent ? "compared" : "nothingSpent" },
    when: null,
    sentence: SAYS.compared({ service, periods, through, spent }),
    service,
    periods,
    from,
    through,
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      spent: moneyOut(c.current),
      spentBefore: moneyOut(c.prior),
      spentMore: c.spentMore,
      spentMorePercent: c.spentMorePercent,
    })),
    total: {
      spent: moneyOut(total.current),
      spentBefore: moneyOut(total.prior),
    },
  };
}
