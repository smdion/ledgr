import { z } from "zod/v4";
import { protectedProcedure } from "../../trpc";
import { getActiveBudgetApi, cacheGet } from "@/lib/budget-api";
import { BUDGET_PROVIDERS } from "@/lib/budget-api/providers";
import { categorySpend } from "@/lib/pure/budget/category-spend";
import { zCalendarDate } from "@/lib/utils/zod-fields";
import { cachedSpendGroups } from "@/server/services/budget/spend-groups";

export const expenseComparisonProcedures = {
  /** Compare expenses between two periods using cached transaction data. */
  computeExpenseComparison: protectedProcedure
    .input(
      z.object({
        currentStart: zCalendarDate,
        currentEnd: zCalendarDate,
        priorStart: zCalendarDate,
        priorEnd: zCalendarDate,
      }),
    )
    .query(async ({ ctx, input }) => {
      const active = await getActiveBudgetApi(ctx.db);
      if (active === "none")
        return { categories: [], total: null, service: null };

      const txCache = await cacheGet(ctx.db, active, "transactions");
      if (!txCache) return { categories: [], total: null, service: active };

      const comparison = categorySpend(
        txCache.data,
        {
          current: { start: input.currentStart, end: input.currentEnd },
          prior: { start: input.priorStart, end: input.priorEnd },
        },
        await cachedSpendGroups(ctx.db, active),
        BUDGET_PROVIDERS[active].expenseExcludedCategories,
      );
      return { ...comparison, service: active };
    }),
};
