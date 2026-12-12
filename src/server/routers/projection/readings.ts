/**
 * Readings: each headline built once on the server, for every surface to word (RULES § Single
 * Computation Path). Under `projection` so every save that invalidates projections refreshes them.
 */
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { coastFireReading } from "@/server/services/readings/coast-fire";
import { coastFireInputSchema } from "./coast-fire";

export const readingsRouter = createTRPCRouter({
  readings: createTRPCRouter({
    /** The Coast FIRE reading; reads a cached Simulation run, never starts one. With no input,
     *  the server builds the saved plan's. */
    getCoastFire: protectedProcedure
      .input(coastFireInputSchema.optional())
      .query(({ ctx, input }) => coastFireReading(ctx, input)),
  }),
});
