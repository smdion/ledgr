import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type {
  decumulationDefaultsInputSchema,
  decumulationOverrideArraySchema,
} from "@/lib/pure/engine/types";
import type { accumulationOverrideArraySchema } from "@/server/services/projection/projection-run";
import { planWithdrawalsStartAge as withdrawalsStartAgeOf } from "@/lib/pure/household/household-timeline";
import { SIMULATION_CONFIDENCE_THRESHOLD } from "@/lib/config/simulation-bar";
import { TRPCError } from "@trpc/server";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { simulatedCoastFirePasses } from "@/lib/pure/retirement/coast-fire";
import { coastFireRunBase } from "./coast-fire-run-base";
import { coastFireProbes } from "@/server/services/projection/coast-fire-search-probes";

/**
 * Not `CoastFireSimulationResult`: its binary-search fields have no meaning for one probe,
 * and `status: "found"` can't express a failing age. `passes` carries that answer.
 */
type CoastFireProbeResult = {
  probeAge: number;
  successRate: number;
  passes: boolean;
  penaltyAvoidedShortfallRate: number;
  medianPenaltyAvoidedShortfallPV: number;
  confidenceThreshold: number;
  mcResult: ReturnType<typeof calculateMonteCarlo>;
};

export async function computeCoastFireProbe(
  ctx: { db: Db; scope: RequestScope; signal?: AbortSignal },
  input: {
    decumulationDefaults: z.output<typeof decumulationDefaultsInputSchema>;
    accumulationOverrides?: z.output<typeof accumulationOverrideArraySchema>;
    decumulationOverrides?: z.output<typeof decumulationOverrideArraySchema>;
    selection?: ProfileSelection;
    snapshotId?: number;
    probeAge: number;
    runId?: string;
  },
) {
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  if (!payload || payload.notConfigured)
    return { result: null, computedAt: null };

  const engineInput = await prepareEngineInput(ctx, payload, input);

  // Server-side range check against the RESOLVED engine input, not
  // just the client's own bounds — same domain findCoastFireAge's
  // binary search already restricts itself to.
  if (
    input.probeAge < engineInput.currentAge ||
    input.probeAge >= withdrawalsStartAgeOf(engineInput)
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `probeAge must be in [${engineInput.currentAge}, ${withdrawalsStartAgeOf(engineInput)})`,
    });
  }

  // Coast FIRE's Simulation runs on the profile's glide path and its household-wide figures.
  const run = await coastFireRunBase(ctx.db, { data, payload }, engineInput);
  if ("notConfigured" in run)
    return { result: null, computedAt: null, notConfigured: run.notConfigured };

  // The search's own run at this age: one cached run per age, whichever asks first.
  const { result: mcResult, computedAt } = await coastFireProbes(
    run.base,
    { priority: "coastFire", runId: input.runId, signal: ctx.signal },
    SIMULATION_CONFIDENCE_THRESHOLD,
    { db: ctx.db },
  ).probeRun(input.probeAge);

  const result: CoastFireProbeResult = {
    probeAge: input.probeAge,
    successRate: mcResult.successRate,
    passes: simulatedCoastFirePasses(mcResult, SIMULATION_CONFIDENCE_THRESHOLD),
    penaltyAvoidedShortfallRate: mcResult.penaltyAvoidedShortfallRate,
    medianPenaltyAvoidedShortfallPV: mcResult.medianPenaltyAvoidedShortfallPV,
    confidenceThreshold: SIMULATION_CONFIDENCE_THRESHOLD,
    mcResult,
  };
  return { result, computedAt: computedAt.toISOString() };
}
