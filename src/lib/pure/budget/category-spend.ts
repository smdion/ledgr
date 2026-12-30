/**
 * The Expenses page's comparison: net spending per budget category in two
 * periods, keyed by category id, so a renamed category keeps its money and
 * two categories with one name never share it. A split counts by its parts.
 */
import { UNNAMED_CATEGORY_LABEL } from "@/lib/config/display-labels/budget-api";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import { transactionLines, type SyncedTransaction } from "./transaction-lines";

type Period = { start: string; end: string };

/** The cached category list, as far as the comparison reads it. */
export type SpendCategoryGroup = {
  name?: string;
  isIncome?: boolean;
  categories: { id: string; name?: string }[];
};

type Total = {
  /** The listed name; absent for a category the list doesn't hold. */
  listed?: string;
  group?: string;
  /** The latest-dated named line's name, for a category not listed. */
  own?: { name: string; date: string };
  current: number;
  prior: number;
};

type Listed = { id: string; name?: string; g: SpendCategoryGroup };
type Line = { categoryId: string | null; categoryName: string | null };

/** A line's place in spending: its listed category (none when the list lacks
 *  it), or null when it isn't spending (no category, an income group, an
 *  excluded name). The comparison and the merchant search count by it. */
export function spendingPlace(
  groups: readonly SpendCategoryGroup[],
  excludedNames: ReadonlySet<string>,
) {
  const listed = new Map(
    groups.flatMap((g) =>
      g.categories.map((c) => [c.id, { ...c, g }] as const),
    ),
  );
  return (line: Line): { id: string; entry?: Listed } | null => {
    if (!line.categoryId) return null;
    const entry = listed.get(line.categoryId);
    if (entry?.g.isIncome) return null;
    const lineName = entry?.name ?? line.categoryName;
    if (lineName && excludedNames.has(lineName)) return null;
    return { id: line.categoryId, entry };
  };
}

/** The day of the first spending in `transactions`: spending before it is not known, never $0.
 *  Only spending dates it, because a tracking account's entries can be years older. */
export function firstSpendingDay(
  transactions: readonly SyncedTransaction[],
  placeOf: ReturnType<typeof spendingPlace>,
): string | null {
  return (
    transactionLines(transactions)
      .filter(placeOf)
      .map((line) => line.date)
      .sort()[0] ?? null
  );
}

/** The categories, each one's group added to a name that two of them share. */
export function nameApart<T extends { name: string; group?: string }>(
  categories: readonly T[],
): T[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { name } of categories)
    (seen.has(name) ? repeated : seen).add(name);
  return categories.map((c) =>
    repeated.has(c.name) && c.group
      ? { ...c, name: `${c.name} (${c.group})` }
      : c,
  );
}

/** Each category's net amount (outflows negative) per period and how much more
 *  it spent, largest current first, with the totals. Income and excluded names
 *  are left out. Named from the list, else the latest line; a shared name adds the group. */
export function categorySpend(
  transactions: readonly SyncedTransaction[],
  periods: { current: Period; prior: Period },
  groups: readonly SpendCategoryGroup[],
  excludedNames: ReadonlySet<string>,
) {
  const placeOf = spendingPlace(groups, excludedNames);
  const within = (date: string, p: Period) => date >= p.start && date <= p.end;
  const totals = new Map<string, Total>();
  for (const line of transactionLines(transactions)) {
    const place = placeOf(line);
    if (!place) continue;
    const { entry } = place;
    const total: Total = totals.get(place.id) ?? {
      listed: entry?.name,
      group: entry?.g.name,
      current: 0,
      prior: 0,
    };
    if (line.categoryName && !(total.own && total.own.date > line.date))
      total.own = { name: line.categoryName, date: line.date };
    if (within(line.date, periods.current)) total.current += line.amount;
    else if (within(line.date, periods.prior)) total.prior += line.amount;
    totals.set(place.id, total);
  }

  const shown = [...totals]
    .map(([id, t]) => ({
      id,
      name: t.listed ?? t.own?.name ?? UNNAMED_CATEGORY_LABEL,
      group: t.group,
      current: roundToCents(t.current),
      prior: roundToCents(t.prior),
    }))
    .filter((t) => t.current !== 0 || t.prior !== 0);
  const categories = nameApart(shown)
    .map(({ id, name, current, prior }) => {
      // Amounts are net with outflows negative, so prior − current is the
      // rise in spending: positive means more spent this period.
      const spentMore = roundToCents(prior - current);
      const ratio = safeDivide(spentMore, Math.abs(prior), null);
      return {
        id,
        name,
        current,
        prior,
        spentMore,
        spentMorePercent: ratio === null ? null : ratio * 100,
      };
    })
    .sort((a, b) => Math.abs(b.current) - Math.abs(a.current));
  const sum = (key: "current" | "prior") =>
    roundToCents(sumBy(categories, (c) => c[key]));
  return {
    categories,
    total: { current: sum("current"), prior: sum("prior") },
  };
}
