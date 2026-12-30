/**
 * `computeProjection`, the unified contribution/distribution engine endpoint
 * (Coast FIRE lives in `coast-fire.ts`).
 */
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import {
  computeProjection,
  computeProjectionInputSchema,
} from "@/server/services/projection/compute-projection";

export const scenariosRouter = createTRPCRouter({
  /**
   * Unified accumulation + decumulation projection from the same DB sources as the other
   * endpoints, with control over withdrawal routing, a contribution cap and sticky-forward
   * overrides.
   */
  computeProjection: protectedProcedure
    .input(computeProjectionInputSchema)
    .query(({ ctx, input }) => computeProjection({ ctx, input })),
});
