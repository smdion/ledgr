/** The Performance page's Retirement rollup as it showed it from the stored yearly totals: every
 *  account counted by its own stored parent category, whatever its type. */
import { computeReturn, sumAccounts } from "../../pure/investments/returns";
import { isRetirementMoney } from "../../config/account-types";
import {
  accountTypeToPerformanceCategory,
  FULLY_RETIREMENT_PERF_CATEGORIES,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
  type UnsplitYear,
} from "../../config/display-labels/performance";
import { getEffectiveCategory } from "../../pure/investments/annual-rollups";
import { sumPageRows } from "./v0128-page-lifetimes";
import type { performanceAnnualRows } from "./v0128-page-rows";

type CategoryRow = ReturnType<
  typeof performanceAnnualRows
>["annualRows"][number];
type Accounts = Parameters<typeof performanceAnnualRows>[1];
type Flows = ReturnType<typeof sumAccounts>;
type LifetimeField =
  "lifetimeGains" | "lifetimeContributions" | "lifetimeMatch";

/** A Retirement rollup row. It has no lifetime of its own: a category's stored
 *  lifetime splits by parent only if its whole history does. */
type RetirementRollupRow = Omit<CategoryRow, LifetimeField> &
  Record<LifetimeField, null>;

const FLOWS: readonly (keyof Flows)[] = [
  "beginBal",
  "contribs",
  "gainLoss",
  "endBal",
  "employer",
  "distributions",
  "fees",
  "rollovers",
];

/** The accounts add up to the stored rows together, every flow to the cent. */
function coveredBy(rows: readonly CategoryRow[], own: Accounts): boolean {
  const stored = sumPageRows(rows);
  const sums = sumAccounts(own);
  return FLOWS.every((k) => Math.abs(stored[k] - sums[k]) < 0.005);
}

/** The accounts' Retirement money, or no part when none is Retirement's. */
function retirementPart(own: Accounts): Flows[] {
  const inRollup = own.filter((a) => isRetirementMoney(a.parentCategory));
  return inRollup.length > 0 ? [sumAccounts(inRollup)] : [];
}

/** The category rows plus one Retirement row per year. A year whose accounts add
 *  up to its rows together counts by its Retirement accounts. In any other year a
 *  category counts by its stored row, or by its accounts when it mixes parents. */
export function withRetirementRollup(
  annualRows: readonly CategoryRow[],
  accounts: Accounts,
  performanceLookups: Parameters<typeof performanceAnnualRows>[2],
  currentYear: number | null,
): {
  annualRows: (CategoryRow | RetirementRollupRow)[];
  unsplitYears: UnsplitYear[];
} {
  const categoryOf = (a: Accounts[number]) =>
    getEffectiveCategory(a, performanceLookups);
  const retirementByType: readonly string[] = FULLY_RETIREMENT_PERF_CATEGORIES;
  const mixed = new Set<string>();
  const place = (
    category: string,
    parentCategory: Parameters<typeof isRetirementMoney>[0],
  ) => {
    if (
      isRetirementMoney(parentCategory) !== retirementByType.includes(category)
    )
      mixed.add(category);
  };
  for (const m of performanceLookups.values())
    place(accountTypeToPerformanceCategory(m.accountType), m.parentCategory);
  for (const a of accounts) place(categoryOf(a), a.parentCategory);

  const categoryRows = annualRows.filter(
    (r) => r.category !== PERF_CATEGORY_RETIREMENT,
  );
  const typeRows = categoryRows.filter((r) => r.category !== PERF_CATEGORY_ALL);
  const years = [...new Set(typeRows.map((r) => r.year))].sort((a, b) => a - b);
  const rollup: RetirementRollupRow[] = [];
  const unsplitYears: UnsplitYear[] = [];
  /** The year's Retirement money, or null when a mixed row can't be split. */
  const partsOf = (
    rows: readonly CategoryRow[],
    own: Accounts,
  ): Flows[] | null => {
    if (own.length > 0 && coveredBy(rows, own)) return retirementPart(own);
    const parts: Flows[] = [];
    for (const row of rows) {
      if (!mixed.has(row.category)) {
        if (retirementByType.includes(row.category))
          parts.push(sumPageRows([row]));
        continue;
      }
      const ofRow = own.filter((a) => categoryOf(a) === row.category);
      if (!coveredBy([row], ofRow)) return null;
      parts.push(...retirementPart(ofRow));
    }
    return parts;
  };
  for (const year of years) {
    const own = accounts.filter((a) => a.year === year);
    const parts = partsOf(
      typeRows.filter((r) => r.year === year),
      own,
    );
    if (parts === null) {
      const reason = own.length === 0 ? "noAccounts" : "accountsDiffer";
      unsplitYears.push({ year, reason });
      continue;
    }
    if (parts.length === 0) continue;
    const total = (k: keyof Flows) => parts.reduce((s, p) => s + p[k], 0);
    const beginning = total("beginBal");
    const contributions = total("contribs");
    const gainLoss = total("gainLoss");
    const distributions = total("distributions");
    const fees = total("fees");
    const rollovers = total("rollovers");
    rollup.push({
      id: -1,
      year,
      category: PERF_CATEGORY_RETIREMENT,
      beginningBalance: beginning,
      totalContributions: contributions,
      yearlyGainLoss: gainLoss,
      endingBalance: total("endBal"),
      annualReturnPct: computeReturn(
        beginning,
        contributions,
        gainLoss,
        distributions,
        fees,
        rollovers,
      ),
      employerContributions: total("employer"),
      distributions,
      fees,
      rollovers,
      lifetimeGains: null,
      lifetimeContributions: null,
      lifetimeMatch: null,
      isCurrentYear: year === currentYear,
      isFinalized:
        categoryRows.find((r) => r.year === year)?.isFinalized ?? false,
    });
  }
  return {
    annualRows: [...categoryRows, ...rollup].sort((a, b) => a.year - b.year),
    unsplitYears,
  };
}
