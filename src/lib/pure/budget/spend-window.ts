/**
 * What the budget app holds for two years' spending: the transactions to read and the months that
 * can be compared. Both years count the same whole months, through the last synced one, as the
 * Expenses page compares a year with the one before.
 */
import type { BudgetApiService } from "@/lib/config/budget-apps";
import type { OlderFailure } from "@/lib/config/display-labels/merchant-spending";
import type {
  SpendGap,
  SpendMonths,
} from "@/lib/config/display-labels/year-compare-spending";
import type { CalendarDate } from "@/lib/utils/calendar-date";
import { calendarMonth, calendarYear } from "@/lib/utils/date";
import { spendingPlace, type SpendCategoryGroup } from "./category-spend";
import type { PayeeTransaction } from "./merchant-spend";
import { transactionLines } from "./transaction-lines";

export const SIDES = ["earlier", "later"] as const;
type Side = (typeof SIDES)[number];
export type BySide<T> = Record<Side, T>;
export const bySide = <T>(of: (side: Side) => T): BySide<T> => ({
  earlier: of("earlier"),
  later: of("later"),
});

/** The app's data for the two years: the synced transactions, older ones read for this comparison
 *  (or why they couldn't be; null when neither year needs them), and what counts as spending. */
export type SpendHistory = {
  years: BySide<number>;
  service: BudgetApiService;
  groups: readonly SpendCategoryGroup[];
  excludedNames: ReadonlySet<string>;
  cached: {
    transactions: readonly PayeeTransaction[];
    from: CalendarDate;
    through: CalendarDate;
  };
  older:
    | { transactions: readonly PayeeTransaction[] }
    | { failed: OlderFailure }
    | null;
};

/** The transactions to read, and each year's months compared, or why it has none. `startsLate` is
 *  the app's first spending where both years count from the month after it. */
export function spendWindow(h: SpendHistory): {
  read: PayeeTransaction[];
  held: BySide<SpendMonths | SpendGap>;
  startsLate?: string;
} {
  const { cached, older, years } = h;
  const fetched = older && "transactions" in older ? older.transactions : [];
  const read = [
    ...cached.transactions.filter((t) => t.date <= cached.through),
    ...fetched.filter((t) => t.date < cached.from),
  ];
  // Only spending dates the history: a tracking account's entries can be years older.
  const placeOf = spendingPlace(h.groups, h.excludedNames);
  const historyFrom = transactionLines(read)
    .filter(placeOf)
    .map((line) => line.date)
    .sort()[0];
  const syncedYear = calendarYear(cached.through);
  const reached = bySide((side): SpendMonths | SpendGap => {
    const year = years[side];
    if (year > syncedYear) return "notSynced";
    if (year < calendarYear(cached.from) && older && "failed" in older)
      return older.failed;
    if (!historyFrom || year < calendarYear(historyFrom))
      return "beforeHistory";
    return {
      from: year === calendarYear(historyFrom) ? calendarMonth(historyFrom) : 1,
      to: year === syncedYear ? calendarMonth(cached.through) : 12,
    };
  });
  const { earlier, later } = reached;
  if (typeof earlier === "string" || typeof later === "string")
    return { read, held: reached };
  // A history that starts after January holds its first month in part, so both start the next.
  const from = earlier.from === 1 ? 1 : earlier.from + 1;
  const to = Math.min(earlier.to, later.to);
  if (from > to) return { read, held: { earlier: "beforeHistory", later } };
  return {
    read,
    held: bySide(() => ({ from, to })),
    ...(from > 1 && { startsLate: historyFrom }),
  };
}
