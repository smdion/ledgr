/**
 * Stress test endpoint: the deterministic projection with the plan's growth rates moved down
 * (Weak markets) and up (Strong markets), for the PlanHealthCard stress-test panel.
 */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import {
  prepareEngineInput,
  prepareProjectionRun,
  setupNotes,
} from "@/server/services/projection/projection-run";
import { runStressTestScenarios } from "@/lib/pure/simulation/stress-test-run";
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
    .query(async ({ ctx, input }) => {
      const { payload } = await prepareProjectionRun(ctx, {
        selection: input?.selection,
        snapshotId: input?.snapshotId,
      });
      if (!payload) return { plan: null, scenarios: [], retirementAge: null };
      // With no return rate set, the shifted return table has no band for today's age.
      if (payload.notConfigured)
        return {
          plan: null,
          scenarios: [],
          retirementAge: null,
          notConfigured: payload.notConfigured,
        };

      // The engine input the nest egg reading runs: the household's saved withdrawal settings
      // and Changes by year. Every row runs it, with only the growth rates moved.
      const resolved = await prepareEngineInput(ctx, payload, {
        decumulationDefaults: { withdrawalTaxPreference: {} },
      });
      const { plan, scenarios } = runStressTestScenarios(resolved);

      return {
        plan,
        scenarios,
        retirementAge: payload.planWithdrawalsStartAge,
        // The input's setup notes (inputWarnings), each once: it runs the
        // saved withdrawal settings and Changes by year, never the page's
        // edits.
        notes: setupNotes([resolved], []),
      };
    }),
});
