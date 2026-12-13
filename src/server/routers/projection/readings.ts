/**
 * Readings: each headline built once on the server, for every surface to word (RULES § Single
 * Computation Path). Under `projection` so every save that invalidates projections refreshes them.
 */
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { coastFireReading } from "@/server/services/readings/coast-fire";
import { planVerdictReading } from "@/server/services/readings/plan-verdict";
import { coastFireInputSchema } from "./coast-fire";
import { peekInputSchema } from "./monte-carlo-peek";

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
      // The Projection half has no rate-seeded year 1, so neither half takes one.
      .input(
        peekInputSchema.omit({ rateSeededDecumulationYear1: true }).optional(),
      )
      .query(({ ctx, input }) => planVerdictReading(ctx, input)),
  }),
});
