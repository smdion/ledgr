import { asc } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import { getEffectiveOtherAssets } from "@/server/services/net-worth/other-assets";
import {
  compareNetWorth,
  comparisonPoint,
} from "@/lib/pure/net-worth/comparison";
import { nearestToYearEnd } from "@/lib/pure/investments/finalize-year";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { toNumber } from "@/lib/utils/numbers";
import { portfolioByTaxTypeFrom } from "@/lib/pure/net-worth/tax-location";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import { getEffectiveOtherLiabilities } from "@/server/services/debts/other-liabilities";

export const comparisonProcedures = {
  /**
   * Compare net worth at two dates. Investments come from the nearest snapshot.
   * Every other balance is today's, or the last year-end's for a past date.
   */
  computeComparison: protectedProcedure
    .input(
      z.object({
        dateFrom: z.string(), // YYYY-MM-DD
        dateTo: z.string().optional(), // YYYY-MM-DD; absent: the household's today
        useMarketValue: z.boolean().optional().default(true),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { asOf, today } = ctx.scope;
      const { dateFrom, dateTo = today, useMarketValue } = input;

      const [
        mortgageLoans,
        extraPayments,
        settings,
        allSnapshots,
        homeImprovementItems,
        yearEnds,
      ] = await Promise.all([
        ctx.db.select().from(schema.mortgageLoans),
        ctx.db
          .select()
          .from(schema.mortgageExtraPayments)
          .orderBy(asc(schema.mortgageExtraPayments.paymentDate)),
        ctx.db.select().from(schema.appSettings),
        ctx.db
          .select()
          .from(schema.portfolioSnapshots)
          .orderBy(asc(schema.portfolioSnapshots.snapshotDate)),
        ctx.db.select().from(schema.homeImprovementItems),
        ctx.db
          .select()
          .from(schema.netWorthAnnual)
          .orderBy(asc(schema.netWorthAnnual.yearEndDate)),
      ]);

      // Resolved once, then read by both balances that come from the budget app.
      const { getActiveBudgetApi } = await import("@/lib/budget-api");
      const activeBudgetApi = await getActiveBudgetApi(ctx.db);
      const [{ cash }, otherAssets, { total: otherLiabilities }] =
        await Promise.all([
          getEffectiveCash(ctx.db, settings, activeBudgetApi),
          getEffectiveOtherAssets(ctx.db, settings, asOf),
          getEffectiveOtherLiabilities(ctx.db, { activeBudgetApi, asOf }),
        ]);

      async function pointAt(date: string) {
        const [nearest] = nearestToYearEnd(date, allSnapshots);
        const accounts = nearest
          ? await getSnapshotRows(ctx.db, nearest.id)
          : [];
        const snapshot = {
          total: accounts.reduce((s, a) => s + toNumber(a.amount), 0),
          byTaxType: portfolioByTaxTypeFrom(accounts),
          snapshotDate: nearest?.snapshotDate ?? null,
        };
        return comparisonPoint(date, snapshot, {
          mortgageLoans,
          extraPayments,
          homeImprovementItems,
          yearEnds,
          todayBalances: { cash, otherAssets, otherLiabilities },
          useMarketValue,
          asOf,
          today,
        });
      }

      const [from, to] = await Promise.all([
        pointAt(dateFrom),
        pointAt(dateTo),
      ]);
      return compareNetWorth(from, to);
    }),
};
