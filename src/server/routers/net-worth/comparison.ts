import { asc } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import { getHome } from "@/server/data/homes";
import { getExtraPayments, getMortgageLoans } from "@/server/data/mortgages";
import { getHomeImprovements } from "@/server/data/home-improvements";
import { getEffectiveOtherAssets } from "@/server/services/net-worth/other-assets";
import {
  compareNetWorth,
  comparisonPoint,
} from "@/lib/pure/net-worth/comparison";
import { loadLinkedAccounts } from "@/server/services/net-worth/linked-accounts";
import { nearestSnapshot } from "@/lib/pure/investments/closing-figures";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { toNumber } from "@/lib/utils/numbers";
import { portfolioByTaxTypeFrom } from "@/lib/pure/net-worth/tax-location";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import { getEffectiveOtherLiabilities } from "@/server/services/debts/other-liabilities";

export const comparisonProcedures = {
  /** Compare net worth at two dates. Investments come from the nearest snapshot.
   *  Other balances: today's, the snapshot day's from the budget app, or the last year-end's. */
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
        home,
        mortgageLoans,
        extraPayments,
        settings,
        allSnapshots,
        homeImprovementItems,
        yearEnds,
      ] = await Promise.all([
        getHome(ctx.db),
        getMortgageLoans(ctx.db),
        getExtraPayments(ctx.db),
        ctx.db.select().from(schema.appSettings),
        ctx.db
          .select()
          .from(schema.portfolioSnapshots)
          .orderBy(asc(schema.portfolioSnapshots.snapshotDate)),
        getHomeImprovements(ctx.db),
        ctx.db.select().from(schema.netWorthAnnual),
      ]);

      // Resolved once, then read by both balances that come from the budget app.
      const { getActiveBudgetApi } = await import("@/lib/budget-api");
      const activeBudgetApi = await getActiveBudgetApi(ctx.db);
      const [{ cash }, otherAssets, { total: otherLiabilities }, linked] =
        await Promise.all([
          getEffectiveCash(ctx.db, settings, activeBudgetApi),
          getEffectiveOtherAssets(ctx.db, settings, asOf),
          getEffectiveOtherLiabilities(ctx.db, { activeBudgetApi, asOf }),
          loadLinkedAccounts(ctx.db, settings, activeBudgetApi),
        ]);

      async function pointAt(date: string) {
        const nearest = nearestSnapshot(date, allSnapshots);
        const accounts = nearest && (await getSnapshotRows(ctx.db, nearest.id));
        const snapshot = accounts && {
          total: accounts.reduce((s, a) => s + toNumber(a.amount), 0),
          byTaxType: portfolioByTaxTypeFrom(accounts),
          snapshotDate: nearest.snapshotDate,
        };
        return comparisonPoint(date, snapshot, {
          home,
          mortgageLoans,
          extraPayments,
          homeImprovementItems,
          yearEnds,
          todayBalances: { cash, otherAssets, otherLiabilities },
          linked,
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
