/** The Performance page's rows for the totals `performanceTotals` works out, and what its tabs and
 *  lifetime cards read from them. */
import {
  isRollupCategory,
  PARENT_CATEGORY_ROLLUPS,
  PERF_CATEGORY_ALL,
} from "@/lib/config/display-labels";
import { sumBy } from "@/lib/utils/math";
import type { TotalsRow } from "./performance-totals";

type YearAndCategory = Pick<TotalsRow, "year" | "category">;
const NO_LIFETIME = {
  lifetimeGains: null,
  lifetimeContributions: null,
  lifetimeMatch: null,
};
/** A row the page builds, with no stored row to edit. */
const BUILT_ON_READ = -1;

/** Each total with the row an edit to it changes: its history row, where no account's record stands
 *  behind the category that year. A total with accounts is edited on the account. */
export function performancePageRows(
  rows: readonly TotalsRow[],
  stored: {
    records: readonly YearAndCategory[];
    history: readonly (YearAndCategory & { id: number })[];
    closedYears: ReadonlySet<number>;
  },
  currentYear: number | null,
) {
  const isOf = (row: YearAndCategory) => (other: YearAndCategory) =>
    other.year === row.year && other.category === row.category;
  return rows.map(({ lifetime, ...row }) => {
    const typed = stored.records.some(isOf(row))
      ? undefined
      : stored.history.find(isOf(row));
    return {
      ...row,
      ...(lifetime ?? NO_LIFETIME),
      id: typed?.id ?? BUILT_ON_READ,
      isCurrentYear: row.year === currentYear,
      isFinalized: stored.closedYears.has(row.year),
    };
  });
}

/** The account-type categories (sorted), then the rollups present. */
export function performanceCategories(
  rows: readonly Pick<TotalsRow, "category">[],
) {
  const present = [...new Set(rows.map((r) => r.category))];
  const accountTypeCategories = present
    .filter((c) => !isRollupCategory(c))
    .sort();
  const parentCategories = PARENT_CATEGORY_ROLLUPS.filter((c) =>
    present.includes(c),
  );
  return {
    categories: [...accountTypeCategories, ...parentCategories],
    accountTypeCategories,
    parentCategories,
  };
}

/** Fees and distributions over every Portfolio year. */
export function performanceLifetimeFlows(rows: readonly TotalsRow[]) {
  const portfolio = rows.filter((r) => r.category === PERF_CATEGORY_ALL);
  return {
    lifetimeFees: sumBy(portfolio, (r) => r.fees),
    lifetimeDistributions: sumBy(portfolio, (r) => r.distributions),
  };
}
