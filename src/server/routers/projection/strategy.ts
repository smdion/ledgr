/**
 * `computeStrategyComparison`, `computeStrategyAnalysis` and `updateAssetClassOverrides`. Both
 * procedures build decumulation defaults via `buildDecumulationDefaults` (projection-run.ts) and
 * override only the compared variable (withdrawalStrategy + strategyParams per candidate).
 */
import { z } from "zod/v4";
import { strategyScopeInput } from "./strategy-scope-input";
import {
  createTRPCRouter,
  protectedProcedure,
  scenarioProcedure,
  expensiveRateLimitMiddleware,
} from "../../trpc";
import { assetClassOverrideSchema } from "@/lib/db/shapes/asset-class-override";
import { saveAssetClassChanges } from "@/server/services/simulation/household-assumptions";
import {
  computeStrategyComparison,
  analyzeStrategy,
} from "@/server/services/projection/strategy-analysis";

export const strategyRouter = createTRPCRouter({
  /**
   * Compare all withdrawal strategies side-by-side.
   *
   * Fetches DB data once, then runs calculateProjection() for each strategy
   * varying only withdrawalStrategy + strategyParams.
   */
  computeStrategyComparison: protectedProcedure
    .input(
      z
        .strictObject({
          ...strategyScopeInput,
          /** Bypass the projection cache and force a fresh comparison — the explicit "Refresh" action, not the default query path. */
          forceRefresh: z.boolean().optional(),
        })
        .optional(),
    )
    .query(({ ctx, input }) => computeStrategyComparison(ctx, input)),

  /** Analyze the active strategy — run what-if MC scenarios and return ranked recommendations. */
  computeStrategyAnalysis: protectedProcedure
    .use(expensiveRateLimitMiddleware)
    .input(z.strictObject(strategyScopeInput).optional())
    .query(({ ctx, input }) => analyzeStrategy(ctx, input)),

  /** Save changes to asset classes' return or volatility; a class not sent keeps what it has saved.
   *  Null clears every class's change. */
  updateAssetClassOverrides: scenarioProcedure
    .input(z.array(assetClassOverrideSchema).nullable())
    .mutation(async ({ ctx, input }) => {
      const saved = await saveAssetClassChanges(ctx.db, input);
      return { updated: true, count: saved.length };
    }),
});
