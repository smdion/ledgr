/** The projection response without the engine run (projection.getProjectionMetadata). */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { settingsRun } from "@/server/services/projection/projection-run";
import { projectionMetadata } from "@/server/services/projection/projection-metadata";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

export const projectionMetadataRouter = createTRPCRouter({
  /** computeProjection's response without the engine run (result null):
   *  settings, budgets and the rest. Not configured still returns it, and so
   *  does a saved value that stops the engine run: these screens mend it. */
  getProjectionMetadata: protectedProcedure
    .input(
      z.strictObject({
        selection: profileSelectionSchema.optional(),
        snapshotId: zId.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { data, payload } = await settingsRun(ctx, input);
      if (!payload) return { result: null };
      return { result: null, ...projectionMetadata(data, payload) };
    }),
});
