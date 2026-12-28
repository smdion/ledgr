/**
 * What the budget app budgeted in each of two years beside what was spent, over the months the
 * spending counts. The amounts are the app's own month records, never Ledgr's budget. A year with
 * a month the app has no record of is null, never $0.
 */
import type { OlderFailure } from "@/lib/config/display-labels/merchant-spending";
import { YEAR_SPENDING_WORDS as SAYS } from "@/lib/config/display-labels/year-compare-spending";
import {
  compareMoney,
  type CompareRow,
} from "@/lib/pure/net-worth/year-compare";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { nameApart, spendingPlace } from "./category-spend";
import type { MonthBudget } from "./month-budget";
import { bySide, SIDES, type BySide, type SpendHistory } from "./spend-window";
import { countedIn, spendIn } from "./year-spend-rows";

/** A category's row holds what was budgeted as `earlier` and what was spent as `later`. */
type YearBudget = { rows: CompareRow[]; total: CompareRow };
export type YearBudgets = { years: BySide<YearBudget | null>; notes: string[] };

/** Each year's months compared, "YYYY-MM": the ones to read from the app. */
export function budgetMonths(h: SpendHistory): BySide<string[]> {
  const { months } = countedIn(h);
  return bySide((side) => {
    const { from, to } = months[side] ?? { from: 1, to: 0 };
    return Array.from(
      { length: to - from + 1 },
      (_, i) => `${h.years[side]}-${String(from + i).padStart(2, "0")}`,
    );
  });
}

/** Each year's budgeted and spent amounts. `excludedGroups` hold no spending (YNAB's card
 *  payments); income and excluded names stay out as they do from spending. */
export function yearBudgetsOf(
  h: SpendHistory,
  read: { months: readonly MonthBudget[] } | { failed: OlderFailure },
  excludedGroups: ReadonlySet<string>,
): YearBudgets {
  if ("failed" in read)
    return {
      years: { earlier: null, later: null },
      notes: [SAYS.budgetFailed(h.service, read.failed)],
    };
  const wanted = budgetMonths(h);
  const held = bySide((side) =>
    read.months.filter(({ month }) => wanted[side].includes(month)),
  );
  const lacks = (side: (typeof SIDES)[number]) =>
    held[side].length < wanted[side].length;
  const placeOf = spendingPlace(h.groups, h.excludedNames);
  const { categories } = spendIn(countedIn(h));

  const yearOf = (side: (typeof SIDES)[number]): YearBudget | null => {
    if (!wanted[side].length || lacks(side)) return null;
    const net = side === "later" ? "current" : "prior";
    const budgeted = held[side]
      .flatMap((month) => month.categories)
      .filter(
        (c) =>
          !excludedGroups.has(c.groupName) &&
          placeOf({ categoryId: c.id, categoryName: c.name }),
      );
    const names = new Map(
      [...categories, ...budgeted].map(({ id, name }) => [id, name]),
    );
    const rows = [...names]
      .map(([id, name]) => {
        const given = budgeted.filter((c) => c.id === id);
        const spent = categories.filter((c) => c.id === id);
        // The app's list names a category as it is called today.
        const listed = placeOf({ categoryId: id, categoryName: name })?.entry;
        return {
          id,
          name: listed?.name ?? name,
          group: listed?.g.name ?? given[0]?.groupName,
          earlier: given.length
            ? roundToCents(sumBy(given, (c) => c.budgeted))
            : null,
          later: 0 - sumBy(spent, (c) => c[net]),
        };
      })
      .filter(({ earlier, later }) => earlier || later)
      .sort((a, b) => b.later - a.later);
    // Only categories with a budget record: spending with none has nothing to compare with.
    const recorded = rows.flatMap(({ earlier, later }) =>
      earlier === null ? [] : [{ earlier, later }],
    );
    const total = {
      earlier: roundToCents(sumBy(recorded, (r) => r.earlier)),
      later: roundToCents(sumBy(recorded, (r) => r.later)),
    };
    return {
      rows: nameApart(rows).map((r) => compareMoney(r.id, r.name, r)),
      total: compareMoney("total", "Total", total),
    };
  };
  return {
    years: bySide(yearOf),
    notes: SIDES.filter(lacks).map((side) =>
      SAYS.noBudget(h.service, h.years[side]),
    ),
  };
}
