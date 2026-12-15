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
   * Runs the projection once per stress scenario (each moves only the growth rates) and
   * returns summary metrics per scenario.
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
      if (!payload) return { scenarios: [], retirementAge: null };
      // With no return rate set, the shifted return table has no band for today's age.
      if (payload.notConfigured)
        return {
          scenarios: [],
          retirementAge: null,
          notConfigured: payload.notConfigured,
        };

      const { baseEngineInput, planRetirementAge } = payload;

      // The shared builder resolves the household's real routing, RMD/QCD and
      // strategy settings; every stress scenario runs them as they are.
      const resolved = await prepareEngineInput(ctx, payload, {
        decumulationDefaults: { withdrawalTaxPreference: {} },
      });
      const scenarios = runStressTestScenarios({
        baseEngineInput,
        decumulationDefaults: resolved.decumulationDefaults,
        // The household's saved "Changes by year" (D6).
        accumulationOverrides: resolved.accumulationOverrides,
        decumulationOverrides: resolved.decumulationOverrides,
      });

      return {
        scenarios,
        retirementAge: planRetirementAge,
        // The input's setup notes (inputWarnings), each once: it runs the
        // saved withdrawal settings and Changes by year, never the page's
        // edits.
        notes: setupNotes([resolved], []),
      };
    }),
});
