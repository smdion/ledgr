/**
 * Stress test endpoint: the deterministic projection with the plan's growth rates moved down
 * (Weak markets) and up (Strong markets), for the PlanHealthCard stress-test panel.
 */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { stressTestRun } from "@/server/services/projection/stress-test";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

export const stressTestRouter = createTRPCRouter({
  /**
   * Runs the plan as it is (the plan's own row) and once per stress row, each moving only the
   * growth rates, and returns each run's summary.
   */
  computeStressTest: protectedProcedure
    .input(
      z
        .strictObject({
          selection: profileSelectionSchema.optional(),
          snapshotId: zId.optional(),
        })
        .optional(),
    )
    .query(async ({ ctx, input }) => (await stressTestRun(ctx, input)).output),
});
