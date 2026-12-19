import { asc } from "drizzle-orm";
import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import { computeMortgageBalance } from "@/lib/pure/debts/mortgage-balance";
import { getEffectiveOtherAssets } from "@/server/services/net-worth/other-assets";
import { computeHomeImpCumulative } from "@/lib/pure/net-worth/historical";
import {
  homeMarketValue,
  homeValueAtCostBasis,
} from "@/lib/pure/net-worth/home-value";
import { compareNetWorth } from "@/lib/pure/net-worth/comparison";
import { nearestToYearEnd } from "@/lib/pure/investments/finalize-year";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { toNumber } from "@/lib/utils/numbers";
import { portfolioByTaxTypeFrom } from "@/lib/pure/net-worth/tax-location";
import { getSnapshotRows } from "@/server/data/snapshot-rows";
import { getEffectiveOtherLiabilities } from "@/server/services/debts/other-liabilities";

export const comparisonProcedures = {
  /**
   * Compare net worth at two dates.
   * Uses nearest portfolio snapshot for investment values, computes mortgage
   * balance at each date, and uses current values for home/cash/other (noted as limitation).
   */
  computeComparison: protectedProcedure
    .input(
      z.object({
        dateFrom: z.string(), // YYYY-MM-DD
        dateTo: z.string(), // YYYY-MM-DD
        useMarketValue: z.boolean().optional().default(true),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { dateFrom, dateTo, useMarketValue } = input;
      const { asOf } = ctx.scope;

      // Fetch shared data needed for both dates
      const [mortgageLoans, extraPayments, settings, allSnapshots, items] =
        await Promise.all([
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
        ]);

      const marketValue = homeMarketValue(mortgageLoans);
      const homeValue = useMarketValue
        ? marketValue
        : homeValueAtCostBasis(
            mortgageLoans,
            marketValue,
            computeHomeImpCumulative(items, asOf.getFullYear()),
          );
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
        const portfolioTotal = accounts.reduce(
          (s, a) => s + toNumber(a.amount),
          0,
        );
        const mortgageBalance = computeMortgageBalance(
          mortgageLoans,
          extraPayments,
          new Date(date + "T00:00:00"),
          asOf,
        );
        return {
          date,
          snapshotDate: nearest?.snapshotDate ?? null,
          portfolioTotal,
          portfolioByTaxType: portfolioByTaxTypeFrom(accounts),
          homeValue,
          cash,
          otherAssets,
          mortgageBalance,
          otherLiabilities,
          netWorth:
            portfolioTotal +
            homeValue +
            cash +
            otherAssets -
            mortgageBalance -
            otherLiabilities,
        };
      }

      const [from, to] = await Promise.all([
        pointAt(dateFrom),
        pointAt(dateTo),
      ]);
      return {
        ...compareNetWorth(from, to),
        limitations: [
          "Home value, cash, and other assets/liabilities use current values for both dates (historical values not tracked).",
          "Portfolio values use the nearest available weekly snapshot.",
        ],
      };
    }),
};
