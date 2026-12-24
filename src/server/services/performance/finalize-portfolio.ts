/** Finalizing a year's category-only rows and its Portfolio row (portfolioRow). */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import {
  isRollupCategory,
  PERF_CATEGORY_ALL,
} from "@/lib/config/display-labels";
import {
  latestByCategory,
  portfolioRow,
  rowColumns,
  storedCategoryYear,
  type YearRow,
} from "@/lib/pure/investments/year-row-values";
import { finalizedAnnualFields } from "@/lib/pure/investments/finalize-year";

type AnnualRow = typeof schema.annualPerformance.$inferSelect;

/** A category row with no account rows keeps its year's figures, with the
 *  lifetime the page shows; then the Portfolio row adds every category. */
export async function finalizePortfolio(
  tx: DbOrTx,
  year: number,
  finalized: ReadonlyMap<string, YearRow>,
  yearRows: readonly AnnualRow[],
  earlierRows: readonly AnnualRow[],
): Promise<void> {
  const earlier = latestByCategory(earlierRows);
  const categories = new Map(finalized);
  for (const r of yearRows) {
    if (isRollupCategory(r.category) || finalized.has(r.category)) continue;
    const row = storedCategoryYear(r, earlier.get(r.category));
    categories.set(r.category, row);
    const { lifetimeGains, lifetimeContributions, lifetimeMatch } =
      rowColumns(row);
    await tx
      .update(schema.annualPerformance)
      .set({
        isFinalized: true,
        isCurrentYear: false,
        lifetimeGains,
        lifetimeContributions,
        lifetimeMatch,
      })
      .where(eq(schema.annualPerformance.id, r.id));
  }
  const fields = finalizedAnnualFields(
    portfolioRow(categories, yearRows, earlierRows),
  );
  await tx
    .insert(schema.annualPerformance)
    .values({ year, category: PERF_CATEGORY_ALL, ...fields })
    .onConflictDoUpdate({
      target: [
        schema.annualPerformance.year,
        schema.annualPerformance.category,
      ],
      set: fields,
    });
}
