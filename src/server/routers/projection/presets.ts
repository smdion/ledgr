/**
 * App-level Simulation settings: the inflation overrides and the Trials and Tax Mode every
 * Simulation runs on. Pure CRUD, with no engine payload or `fetchRetirementData`.
 */
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import { createTRPCRouter, scenarioProcedure } from "../../trpc";
import * as schema from "@/lib/db/schema";
import { upsertSetting } from "@/server/data/settings";
import { SIMULATION_TRIAL_CHOICES } from "@/lib/pure/simulation/run-settings";
import { SIMULATION_TAX_MODES } from "@/lib/constants/simulation-tax-modes";
import { saveSimulationRunSettings } from "@/server/services/simulation/simulation-run";

export const presetsRouter = createTRPCRouter({
  /** Save the Trials or Tax Mode every Simulation runs on, merged with the other; the saved pair. */
  updateSimulationRunSettings: scenarioProcedure
    .input(
      z.union([
        z.strictObject({ numTrials: z.literal(SIMULATION_TRIAL_CHOICES) }),
        z.strictObject({ taxMode: z.enum(SIMULATION_TAX_MODES) }),
      ]),
    )
    .mutation(({ ctx, input }) => saveSimulationRunSettings(ctx.db, input)),

  /** Persist MC stochastic inflation overrides to appSettings. */
  updateInflationOverrides: scenarioProcedure
    .input(
      // The spread of each year's inflation around the plan's own rates
      // (the rates themselves are the plan's, not the Simulation's).
      z.object({
        stdDev: z.number().min(0).max(0.1).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { db } = ctx;
      const key = "mc_inflation_overrides";
      const isEmpty = input.stdDev === undefined;
      if (isEmpty) {
        await db
          .delete(schema.appSettings)
          .where(eq(schema.appSettings.key, key));
        return { updated: true };
      }
      await upsertSetting(db, key, input);
      return { updated: true };
    }),
});
