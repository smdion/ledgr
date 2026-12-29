import type { z } from "zod/v4";
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import type {
  decumulationDefaultsInputSchema,
  decumulationOverrideArraySchema,
} from "@/lib/pure/engine/types";
import type { accumulationOverrideArraySchema } from "@/server/services/projection/projection-run";
import {
  applyAssetClassOverrides,
  loadHouseholdAssumptions,
  type AssetClassOverride,
} from "@/server/services/simulation/household-assumptions";
import { assertActiveAssetClasses } from "./asset-class-overrides";
import { growthToday } from "./growth-today";
import { simulationNotConfigured } from "@/lib/pure/simulation/monte-carlo";
import { peekSimulation, sharedSimulation } from "./shared-simulation-run";
import { simulationInputOf } from "./mc-inputs";
import { simulationEngineInput } from "./simulation-engine-input";
import { retirementSpendingGrowth } from "@/lib/pure/engine";
import { sumBy } from "@/lib/utils/math";
import type { SimulationTaxMode } from "@/lib/constants/simulation-tax-modes";
import { simulationRun } from "./simulation-run";
import {
  prepareEngineInput,
  prepareProjectionRun,
} from "@/server/services/projection/projection-run";
import { resolveInflationRisk } from "@/lib/pure/simulation/inflation-risk";
import { gkAnchorRangeOf, gkBandOf } from "@/lib/pure/simulation/anchor-range";
import { glidePathDescription } from "@/lib/config/display-labels/simulation";

export async function computeMonteCarloProjection(
  ctx: { db: Db; scope: RequestScope; signal?: AbortSignal },
  input: {
    /** Unsent: the household's saved Trials and Tax Mode (simulation-run.ts). */
    numTrials?: number;
    seed?: number;
    taxMode?: SimulationTaxMode;
    selection?: ProfileSelection;
    assetClassOverrides?: AssetClassOverride[];
    decumulationDefaults: z.output<typeof decumulationDefaultsInputSchema>;
    accumulationOverrides?: z.output<typeof accumulationOverrideArraySchema>;
    decumulationOverrides?: z.output<typeof decumulationOverrideArraySchema>;
    inflationRisk?: { stdDev: number };
    snapshotId?: number;
    peekOnly?: boolean;
    runId?: string;
  },
) {
  // The plan's payload; its growth model holds the saved changes. With no plan, the household's.
  const { profiles, data, payload } = await prepareProjectionRun(ctx, {
    selection: input.selection,
    snapshotId: input.snapshotId,
  });
  const saved =
    payload?.growthModel ?? (await loadHouseholdAssumptions(ctx.db));
  const savedOverrides = {
    assetClassOverrides: saved.savedAssetOverrides,
    inflationOverrides: saved.savedInflationOverrides,
  };

  // The projection can't run: its card says why.
  if (!payload || payload.notConfigured)
    return { result: null, savedOverrides };

  const {
    settings,
    age,
    planWithdrawalsStartAge,
    planEndAge,
    totalCompensation,
    accumulationExpenses,
  } = payload;

  // The full engine input, as getProjection builds it. Coast FIRE's chart reads
  // computeCoastFireSimulation's final probe, never this procedure.
  const engineInput = await prepareEngineInput(ctx, payload, input);

  const retirementBuckets = payload.simpleTaxMode.retirementBuckets;
  const run = simulationRun(data, payload, engineInput, input);

  // ----- The profile's glide path and growth (services/simulation/growth-model.ts) -----
  const { growthModel: model } = payload;
  assertActiveAssetClasses(model.dbAssetClasses, input.assetClassOverrides);

  const mcAssetClasses = applyAssetClassOverrides(
    model.dbAssetClasses,
    model.savedAssetOverrides,
    input.assetClassOverrides,
  );
  const { mix: mcGlidePath, correlations: mcCorrelations } = model;
  // Nothing to draw returns from: say so rather than run on 0%.
  const notConfigured = simulationNotConfigured(
    { found: model.found },
    mcAssetClasses,
    mcGlidePath,
    mcCorrelations,
  );
  if (notConfigured) return { result: null, notConfigured, savedOverrides };

  const effectiveInflationRisk = resolveInflationRisk({
    ui: input.inflationRisk,
    saved: model.savedInflationOverrides,
  });

  // The run's fixed-return line always grows at the plan's own rates, whatever the trials do.
  const mcEngineInput = await simulationEngineInput(
    ctx.db,
    run.engineInput,
    mcGlidePath,
  );
  const simulationInput = simulationInputOf(
    model,
    { engineInput: mcEngineInput, numTrials: run.numTrials },
    {
      seed: input.seed,
      assetClasses: mcAssetClasses,
      inflationRisk: effectiveInflationRisk,
    },
  );
  const { seed, centreRates } = simulationInput;
  // A peek (a dashboard tile's) reads a finished run and never starts one.
  const finished = input.peekOnly
    ? await peekSimulation(ctx.db, simulationInput)
    : await sharedSimulation(ctx, simulationInput, input.runId);
  const result = finished?.result ?? null;

  return {
    result,
    simulationInputs: {
      seed,
      computedAt: finished?.computedAt.toISOString() ?? null,
      currentAge: age,
      retirementAge: planWithdrawalsStartAge,
      endAge: planEndAge,
      // Retirement money only: what the simulation's answers count.
      startingBalance:
        retirementBuckets.preTax +
        retirementBuckets.taxFree +
        retirementBuckets.hsa +
        retirementBuckets.afterTax,
      annualContributions:
        sumBy(
          Object.values(payload.simpleTaxMode.defaults.baseYearContributions),
          (v) => v,
        ) +
        sumBy(
          Object.values(payload.simpleTaxMode.defaults.baseYearEmployerMatch),
          (v) => v,
        ),
      annualExpenses: accumulationExpenses,
      /** The Retirement budget for a year: the amount set, else its Budget Profile's total. */
      retirementBudget: payload.decumulationExpenses,
      // The rates, as the engine runs them, that trials vary around (inflation risk is the spread).
      inflationRate: mcEngineInput.inflationRate,
      spendingRaiseRate: retirementSpendingGrowth(mcEngineInput),
      spendingRaiseSet: mcEngineInput.postRetirementRaise !== undefined,
      salary: totalCompensation,
      glidePathAges: mcGlidePath.map((gp) => gp.age),
      glidePath: mcGlidePath,
      preset: model.glidePath,
      /** The trials centre on yearly rates, the pick's own or the plan's, or draw from the mix. */
      centred: centreRates !== undefined,
      presetLabel: model.label,
      presetDescription: glidePathDescription(model.glidePath),
      inflationRisk: effectiveInflationRisk,
      gkAnchorRange: gkAnchorRangeOf(result?.percentileBands),
      withdrawalStrategy: settings.withdrawalStrategy,
      guardrails: gkBandOf(mcEngineInput.decumulationDefaults),
      decumulationExpenseOverride: payload.retirementBudget.annualExpenses,
      accumulationExpenseOverride: profiles.accumulationExpenseOverride,
      taxMode: run.taxMode,
      ...growthToday(model, {
        age,
        assetClasses: mcAssetClasses,
        centreRates,
        plan: mcEngineInput,
        overrides: input.assetClassOverrides,
      }),
      correlations: mcCorrelations,
    },
    savedOverrides,
  };
}
