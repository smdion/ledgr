/**
 * Multi-year withdrawal-policy optimizer endpoint: a synchronous, uncached query
 * over the same `fetchRetirementData` / `buildEnginePayload` input as Coast FIRE.
 */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";
import { createTRPCRouter, protectedProcedure } from "../../trpc";
import { bracketIncomeTops } from "@/lib/pure/retirement/bracket-income-tops";
import { optimizeRothBracketTarget } from "@/lib/pure/retirement/withdrawal-bracket-optimizer";
import {
  prepareEngineInput,
  prepareProjectionRun,
  setupNotes,
} from "@/server/services/projection/projection-run";
import {
  accumulationOverrideSchema,
  decumulationOverrideSchema,
} from "./_shared";
import { decumulationDefaultsInputSchema } from "@/lib/pure/engine/types";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

export const withdrawalBracketOptimizerRouter = createTRPCRouter({
  /**
   * Finds the `rothBracketTarget` leaving the most after-tax value in today's dollars while
   * still funding spending, against the requested profile's data.
   * See `optimizeRothBracketTarget` for the scoring.
   */
  computeWithdrawalBracketOptimizer: protectedProcedure
    .input(
      z.strictObject({
        // Mirrors computeCoastFire's input subset that affects the engine.
        decumulationDefaults: decumulationDefaultsInputSchema,
        accumulationOverrides: accumulationOverrideSchema,
        decumulationOverrides: decumulationOverrideSchema,
        selection: profileSelectionSchema.optional(),
        snapshotId: zId.optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      const { payload } = await prepareProjectionRun(ctx, {
        selection: input.selection,
        snapshotId: input.snapshotId,
      });
      // `notes` on every branch: the Profiles page's Retirement tab
      // (TaxesSection) reads them off the response it is passed.
      if (!payload) return { result: null, incomeTops: null, notes: [] };
      if (payload.notConfigured)
        return {
          result: null,
          incomeTops: null,
          notConfigured: payload.notConfigured,
          notes: [],
        };

      const engineInput = await prepareEngineInput(ctx, payload, input);

      return {
        result: optimizeRothBracketTarget(engineInput),
        // The Bracket Ceiling's list shows them.
        incomeTops: bracketIncomeTops(
          engineInput.decumulationDefaults.distributionTaxRates,
          engineInput.asOfDate.getFullYear(),
        ),
        // The input's setup notes (inputWarnings), each once: the same
        // notes the projection shows.
        notes: setupNotes([engineInput], []),
      };
    }),
});
