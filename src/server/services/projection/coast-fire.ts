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
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import {
  retiredCoastFireAnswer,
  type CoastFireAnswer,
} from "@/lib/pure/retirement/coast-fire";
import { coastFireProbes } from "@/server/services/projection/coast-fire-search-probes";
import { coastFireRunBase } from "./coast-fire-run-base";
import {
  hashEngineInput,
  readProjectionCache,
  writeProjectionCache,
} from "@/server/services/projection/projection-cache";
import { writeStamp } from "@/lib/utils/clock";

/** `computeCoastFireSimulation`'s cacheable result, every branch of the search
 *  (a not-configured state returns none and is never cached). */
type CoastFireSimulationResult = CoastFireAnswer & {
  successRate: number;
  stopNowSuccessRate: number;
  /** % of stop-now trials failing because penalty-exposed money was excluded:
   *  tells "can't reach the money before 59½" from "ran out" when stopNowSuccessRate is low. */
  stopNowPenaltyAvoidedShortfallRate: number;
  /** Median shortfall (today's $) among stop-now trials with a penalty-avoided
   *  shortfall (MonteCarloResult's medianPenaltyAvoidedShortfallPV). */
  stopNowMedianPenaltyAvoidedShortfallPV: number;
  confidenceThreshold: number;
  retired: boolean;
  probesRun: number;
  mcResult: MonteCarloResult;
};

export async function computeCoastFireSimulation(
  ctx: { db: Db; scope: RequestScope; signal?: AbortSignal },
  input: {
    decumulationDefaults: z.output<typeof decumulationDefaultsInputSchema>;
    accumulationOverrides?: z.output<typeof accumulationOverrideArraySchema>;
    decumulationOverrides?: z.output<typeof decumulationOverrideArraySchema>;
    selection?: ProfileSelection;
    snapshotId?: number;
    forceRefresh?: boolean;
    peekOnly?: boolean;
    runId?: string;
  },
) {
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  // No return rate: the projection card says so; nothing to search.
  if (!payload || payload.notConfigured)
    return { result: null, computedAt: null };
  const engineInput = await prepareEngineInput(ctx, payload, input);
  // Like computeSimulation, on the profile's glide path but with no run changes, for reproducibility.
  const run = await coastFireRunBase(ctx.db, { data, payload }, engineInput);
  // Nothing to draw returns from: a state, not a verdict.
  if ("notConfigured" in run)
    return { result: null, computedAt: null, notConfigured: run.notConfigured };
  // The probe seed is fixed, so the search is a pure function of its base run.
  const inputHash = hashEngineInput("coastFireMc", run.base);
  // peekOnly always reads the real cache, as the Simulation's run does.
  const cached =
    input.forceRefresh && !input.peekOnly
      ? null
      : await readProjectionCache<CoastFireSimulationResult>(ctx.db, inputHash);
  if (cached) {
    return {
      result: cached.result,
      computedAt: cached.computedAt.toISOString(),
    };
  }
  if (input.peekOnly) {
    // Cache-read-only path for dashboard tiles: never runs the (expensive)
    // binary search, just reports a prior real run if one exists.
    return { result: null, computedAt: null };
  }

  const CONFIDENCE = SIMULATION_CONFIDENCE_THRESHOLD;
  // Runs today, the year before retiring, then halves the ages between: about `steps` runs.
  const maxCoastAge = withdrawalsStartAgeOf(engineInput) - 1;
  const retired = engineInput.currentAge > maxCoastAge;
  const span = maxCoastAge - engineInput.currentAge;
  const steps = span < 1 ? 1 : 2 + Math.ceil(Math.log2(span));
  const verdict = { confidenceThreshold: CONFIDENCE, retired };

  const probes = coastFireProbes(
    run.base,
    { priority: "coastFire", runId: input.runId, signal: ctx.signal },
    CONFIDENCE,
    { db: ctx.db, fresh: input.forceRefresh, steps },
  );
  const { probeSimulation, passes, probeAt } = probes;

  if (retired) {
    const fullResult = await probeSimulation(engineInput.currentAge);
    const retiredPasses = passes(fullResult);
    const result: CoastFireSimulationResult = {
      ...retiredCoastFireAnswer(retiredPasses, engineInput.currentAge),
      successRate: fullResult.successRate,
      stopNowSuccessRate: fullResult.successRate,
      stopNowPenaltyAvoidedShortfallRate:
        fullResult.penaltyAvoidedShortfallRate,
      stopNowMedianPenaltyAvoidedShortfallPV:
        fullResult.medianPenaltyAvoidedShortfallPV,
      ...verdict,
      probesRun: probes.count(),
      mcResult: fullResult,
    };
    await writeProjectionCache(ctx.db, inputHash, result, null);
    return { result, computedAt: writeStamp().toISOString() };
  }

  // Stopping today runs on every branch: the card shows its rate next to the found age.
  const stopNowResult = await probeSimulation(engineInput.currentAge);
  const stopNowSuccessRate = stopNowResult.successRate;
  if (passes(stopNowResult)) {
    const result: CoastFireSimulationResult = {
      coastFireAge: engineInput.currentAge,
      status: "already_coast" as const,
      successRate: stopNowSuccessRate,
      stopNowSuccessRate,
      stopNowPenaltyAvoidedShortfallRate:
        stopNowResult.penaltyAvoidedShortfallRate,
      stopNowMedianPenaltyAvoidedShortfallPV:
        stopNowResult.medianPenaltyAvoidedShortfallPV,
      ...verdict,
      probesRun: probes.count(),
      mcResult: stopNowResult,
    };
    await writeProjectionCache(ctx.db, inputHash, result, null);
    return { result, computedAt: writeStamp().toISOString() };
  }

  // Probe stopping the year before retirement — is the plan reachable at all?
  const stopLateResult = await probeSimulation(maxCoastAge);
  if (!passes(stopLateResult)) {
    const result: CoastFireSimulationResult = {
      coastFireAge: null,
      status: "unreachable" as const,
      successRate: stopLateResult.successRate,
      stopNowSuccessRate,
      stopNowPenaltyAvoidedShortfallRate:
        stopNowResult.penaltyAvoidedShortfallRate,
      stopNowMedianPenaltyAvoidedShortfallPV:
        stopNowResult.medianPenaltyAvoidedShortfallPV,
      ...verdict,
      probesRun: probes.count(),
      mcResult: stopLateResult,
    };
    await writeProjectionCache(ctx.db, inputHash, result, null);
    return { result, computedAt: writeStamp().toISOString() };
  }

  // Binary search for earliest passing age.
  let lo = engineInput.currentAge + 1;
  let hi = maxCoastAge;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (await probeAt(mid)) {
      hi = mid;
    } else {
      lo = mid + 1;
    }
  }

  // `lo` passed in the search, or is stopLate's age: the chart and hero card read its run.
  const finalResult = await probeSimulation(lo);

  const result: CoastFireSimulationResult = {
    coastFireAge: lo,
    status: "found" as const,
    successRate: finalResult.successRate,
    stopNowSuccessRate,
    stopNowPenaltyAvoidedShortfallRate:
      stopNowResult.penaltyAvoidedShortfallRate,
    stopNowMedianPenaltyAvoidedShortfallPV:
      stopNowResult.medianPenaltyAvoidedShortfallPV,
    ...verdict,
    probesRun: probes.count(),
    mcResult: finalResult,
  };
  await writeProjectionCache(ctx.db, inputHash, result, null);
  return { result, computedAt: writeStamp().toISOString() };
}
