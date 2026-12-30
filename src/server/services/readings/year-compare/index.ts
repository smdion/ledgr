/**
 * The year comparison reading: two of Historical's years side by side, one section per file in
 * this folder. Compare Years shows and prints it.
 */
import type { Db } from "@/lib/db";
import {
  yearsToCompare,
  type CompareYear,
} from "@/lib/pure/net-worth/year-compare";
import type { RequestScope } from "@/server/data/request-scope";
import { loadAccountsSoFar } from "@/server/services/net-worth/accounts-so-far";
import { loadYearAssets } from "@/server/services/net-worth/year-assets";
import { withYearJustEnded } from "@/server/services/net-worth/year-just-ended";
import { computePerformanceSummary } from "@/server/services/performance/summary";
import { sharedBuilds } from "@/server/services/shared-builds";
import { aheadSection, loadAheadLimits } from "./ahead";
import { contributionsSection } from "./contributions";
import { investmentsSection } from "./investments";
import { netWorthSection, type HistoricalRow } from "./net-worth";
import { listYearCloseRecords, outlookSection } from "./outlook";
import { paySection } from "./pay";
import { savingsRateSection } from "./savings-rate";
import { taxesSection } from "./taxes";

type Ctx = { db: Db; scope: RequestScope };
// Picking other years reads the same summary: kept 5 s, as the year ends are, dropped by any write.
const performanceBuilds =
  sharedBuilds<Awaited<ReturnType<typeof computePerformanceSummary>>>(5_000);
const closeRecords =
  sharedBuilds<Awaited<ReturnType<typeof listYearCloseRecords>>>(5_000);
const aheadLimits =
  sharedBuilds<Awaited<ReturnType<typeof loadAheadLimits>>>(5_000);

/** The comparison of the years picked, or of the default two. `pair` and `sections` are null
 *  when no year is recorded. */
export async function yearCompareReading(
  ctx: Ctx,
  picked?: { yearA: number; yearB: number },
) {
  const loaded = await loadYearAssets(ctx.db, ctx.scope.asOf, undefined);
  const rows = (await withYearJustEnded(ctx.db, ctx.scope.asOf, loaded)).map(
    ({ row }): HistoricalRow => row,
  );
  const recorded = rows
    .map((row): CompareYear => {
      const ended = row.notClosed ? "notClosed" : "closed";
      return { year: row.year, state: row.isCurrent ? "soFar" : ended };
    })
    .sort((a, b) => b.year - a.year);
  const pair = yearsToCompare(recorded, picked);
  const rowOf = ({ year }: CompareYear) =>
    rows.find((r) => r.year === year) ?? null;
  const years = pair && {
    earlier: rowOf(pair.earlier),
    later: rowOf(pair.later),
  };
  const performance = () =>
    performanceBuilds.share(ctx.db, ctx.scope.today, () =>
      computePerformanceSummary(ctx.db, ctx.scope),
    );
  const untyped = new Set(
    (await performance()).annualRows.flatMap((r) =>
      r.nothingTyped ? [r.year] : [],
    ),
  );
  const closes = () =>
    closeRecords.share(ctx.db, "closes", () => listYearCloseRecords(ctx.db));
  return {
    /** Every year that can be picked, newest first. */
    recorded,
    pair,
    sections: years && {
      netWorth: netWorthSection(years, rows, loaded.yearEnd, ctx.scope.asOf),
      investments: investmentsSection(years, await performance(), untyped),
      contributions: await contributionsSection(
        ctx,
        years,
        await performance(),
        untyped,
        loaded.yearEnd.inputs.people,
      ),
      pay: await paySection(ctx, years, loaded.yearEnd.inputs, await closes()),
      taxes: taxesSection(years, loaded.yearEnd.payNotes),
      savingsRate: savingsRateSection(
        years,
        await loadAccountsSoFar(ctx, [years.earlier, years.later]),
      ),
      outlook: outlookSection(
        years,
        rows,
        loaded.yearEnd.inputs,
        await closes(),
        ctx.scope.asOf.getFullYear(),
      ),
    },
    /** This calendar year against the next: apart from `sections`, which compare the pair. */
    ahead:
      years &&
      aheadSection(
        await aheadLimits.share(ctx.db, ctx.scope.today, () =>
          loadAheadLimits(ctx.scope),
        ),
        await performance(),
      ),
    /** The household's day the figures were read. */
    today: ctx.scope.today,
  };
}
