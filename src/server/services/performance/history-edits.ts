/**
 * Edits to history rows (performance_history): the money no account's record holds. One is typed
 * into directly where no account stands behind its category that year. A return recorded by hand
 * goes back to the formula once the money it described changes.
 */
import { and, eq, inArray } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { HALF_CENT } from "@/lib/constants";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
  type AnnualCategory,
} from "@/lib/pure/investments/annual-rollups";
import {
  FIGURES,
  type LifetimeTotals,
  type YearFigures,
} from "@/lib/pure/investments/performance-totals";
import { toNumber } from "@/lib/utils/numbers";
import { listPerformanceAccounts } from "@/server/data/account-names";
import {
  getAccountRowsOfYear,
  listClosedYears,
} from "@/server/data/performance-rows";

type HistoryRow = typeof schema.performanceHistory.$inferSelect;
type Figures = Record<keyof YearFigures, string>;

const LIFETIMES = [
  "lifetimeGains",
  "lifetimeContributions",
  "lifetimeMatch",
] as const satisfies readonly (keyof LifetimeTotals)[];

/** Whether `edit` moves any of a year's eight figures. */
export const movesMoney = (before: Figures, edit: Partial<Figures>): boolean =>
  FIGURES.some(
    (f) =>
      edit[f] !== undefined &&
      Math.abs(toNumber(edit[f]) - toNumber(before[f])) >= HALF_CENT,
  );

/** The categories an account has a record in that year. */
async function recordedCategories(
  tx: DbOrTx,
  year: number,
): Promise<ReadonlySet<AnnualCategory>> {
  const records = await getAccountRowsOfYear(tx, year);
  const lookups = buildPerfAccountLookups(await listPerformanceAccounts(tx));
  return new Set(records.map((r) => getEffectiveCategory(r, lookups)));
}

/** Whether an account's record stands behind the row's category that year, so the money is edited
 *  there. */
export const hasRecords = async (
  tx: DbOrTx,
  { year, category }: Pick<HistoryRow, "year" | "category">,
): Promise<boolean> => (await recordedCategories(tx, year)).has(category);

/** Deletes the year's history rows that hold nothing: no money, lifetime or recorded return. */
async function dropEmptyHistory(tx: DbOrTx, year: number): Promise<void> {
  const h = schema.performanceHistory;
  const rows = await tx.select().from(h).where(eq(h.year, year));
  const empty = rows.filter(
    (r) =>
      r.annualReturnPct === null &&
      [...FIGURES, ...LIFETIMES].every((f) => toNumber(r[f]) === 0),
  );
  if (empty.length > 0)
    await tx.delete(h).where(
      inArray(
        h.id,
        empty.map((r) => r.id),
      ),
    );
}

/** Clears the returns recorded for these totals' year, now that their money has changed. */
async function forgetReturnsOf(
  tx: DbOrTx,
  year: number,
  totals: readonly (AnnualCategory | typeof PERF_CATEGORY_ALL)[],
): Promise<void> {
  const h = schema.performanceHistory;
  await tx
    .update(h)
    .set({ annualReturnPct: null })
    .where(and(eq(h.year, year), inArray(h.category, [...totals])));
  await dropEmptyHistory(tx, year);
}

type AccountRecord = typeof schema.accountPerformance.$inferSelect;

/** Clears the returns recorded for the categories these accounts' records count in. On its own
 *  it's for an account changing category, which leaves Portfolio's money as it was. */
export async function forgetCategoryReturns(
  tx: DbOrTx,
  records: readonly AccountRecord[],
): Promise<void> {
  const lookups = buildPerfAccountLookups(await listPerformanceAccounts(tx));
  for (const [year, ofYear] of Map.groupBy(records, (r) => r.year))
    await forgetReturnsOf(
      tx,
      year,
      ofYear.map((r) => getEffectiveCategory(r, lookups)),
    );
}

/** Clears every recorded return these accounts' records count in, now that their money has
 *  changed. */
export async function forgetRecordedReturns(
  tx: DbOrTx,
  changed: readonly AccountRecord[],
): Promise<void> {
  await forgetCategoryReturns(tx, changed);
  for (const year of new Set(changed.map((r) => r.year)))
    await forgetReturnsOf(tx, year, [PERF_CATEGORY_ALL]);
}

/**
 * Call after giving an account a record in `years`, or moving its records to another category.
 * While a year is open its accounts say the whole of it, so money typed for a category's year with
 * no accounts gives way to them; the row's lifetime from before the year stays. In a closed year
 * both count.
 */
export async function recordsReplaceHistory(
  tx: DbOrTx,
  years: Iterable<number>,
): Promise<void> {
  const h = schema.performanceHistory;
  const closed = await listClosedYears(tx);
  for (const year of new Set(years)) {
    if (closed.has(year)) continue;
    await tx
      .update(h)
      .set({
        beginningBalance: "0",
        totalContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: "0",
        employerContributions: "0",
        distributions: "0",
        fees: "0",
        rollovers: "0",
        annualReturnPct: null,
      })
      .where(
        and(
          eq(h.year, year),
          inArray(h.category, [...(await recordedCategories(tx, year))]),
        ),
      );
    // Portfolio may have counted the money that gave way.
    await forgetReturnsOf(tx, year, [PERF_CATEGORY_ALL]);
  }
}

/** An edit to a history row's own figures. A return sent with it is recorded; left out, new money
 *  clears the one before. */
export async function editHistoryRow(
  tx: DbOrTx,
  before: HistoryRow,
  edit: Partial<Figures & Pick<HistoryRow, "annualReturnPct">>,
): Promise<void> {
  const h = schema.performanceHistory;
  const moved = movesMoney(before, edit);
  await tx
    .update(h)
    .set(moved ? { annualReturnPct: null, ...edit } : edit)
    .where(eq(h.id, before.id));
  // Portfolio's return described the old money too.
  if (moved) await forgetReturnsOf(tx, before.year, [PERF_CATEGORY_ALL]);
}
