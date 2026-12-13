/**
 * Readings: each headline built once on the server, for every surface to word (RULES § Single
 * Computation Path). Under `projection` so every save that invalidates projections refreshes them.
 */
import { z } from "zod/v4";
import { zInt4 } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { coastFireReading } from "@/server/services/readings/coast-fire";
import { planVerdictReading } from "@/server/services/readings/plan-verdict";
import { yearReading } from "@/server/services/readings/year";
import { coastFireInputSchema } from "./coast-fire";
import { peekInputSchema } from "./monte-carlo-peek";

// The Projection half has no rate-seeded year 1, so neither half takes one.
const planInputSchema = peekInputSchema.omit({
  rateSeededDecumulationYear1: true,
});

export const readingsRouter = createTRPCRouter({
  readings: createTRPCRouter({
    /** The Coast FIRE reading; reads a cached Simulation run, never starts one. With no input,
     *  the server builds the saved plan's. */
    getCoastFire: protectedProcedure
      .input(coastFireInputSchema.optional())
      .query(({ ctx, input }) => coastFireReading(ctx, input)),
    /** The plan verdict reading: the Projection and the cached Simulation run against the one
     *  bar; never starts a run. With no input, the server builds the saved plan's. */
    getPlanVerdict: protectedProcedure
      .input(planInputSchema.optional())
      .query(({ ctx, input }) => planVerdictReading(ctx, input)),
    /** One year as the Retirement page's chart reads it, in today's and nominal dollars; never
     *  starts a run. With no plan, the server builds the saved plan's. */
    getYear: protectedProcedure
      .input(z.object({ year: zInt4, plan: planInputSchema.optional() }))
      .query(({ ctx, input }) => yearReading(ctx, input)),
  }),
});
