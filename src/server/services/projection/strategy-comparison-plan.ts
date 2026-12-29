/**
 * The strategy comparison's plan and cache key, built without running a strategy, so a caller
 * can look up the cached comparison without starting one.
 */
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { comparisonRunOn, type StrategyScope } from "./strategy-compare-run";
import { planStartOf } from "@/lib/pure/household/household-timeline";
import { readStoredStrategy } from "@/lib/db/stored-strategy-key";
import { simulationEngineInput } from "@/server/services/simulation/simulation-engine-input";
import {
  buildDecumulationDefaults,
  prepareProjectionRun,
  resolveProjectionOverrides,
  setupNotes,
} from "@/server/services/projection/projection-run";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { simulationInputsOf } from "@/server/services/simulation/mc-inputs";
import { hashEngineInput } from "@/server/services/projection/projection-cache";
import { calendarYear } from "@/lib/utils/date";

/** The plan every strategy runs, and the key its comparison is cached under; `ready` false
 *  when there is no plan to compare. */
export async function strategyComparisonPlan(
  ctx: { db: Db; scope: RequestScope },
  input: StrategyScope | undefined,
) {
  // The household's saved "Changes by year" apply to every strategy:
  // a comparison without them describes a different plan.
  const settingNotes: string[] = [];
  const saved = await resolveProjectionOverrides(ctx, {}, settingNotes);
  const { data, payload } = await prepareProjectionRun(ctx, {
    selection: input?.selection,
    snapshotId: input?.snapshotId,
  });
  if (!payload) return { ready: false as const, notConfigured: null };
  const run = { data, simpleTaxMode: payload.simpleTaxMode };
  if (payload.notConfigured)
    return { ready: false as const, notConfigured: payload.notConfigured };
  const { growthModel } = payload;
  const simulation = simulationInputsOf(growthModel);
  const { preset, notConfigured } = simulation;
  const glidePath = simulation.mcGlidePath;
  const { settings, distributionTaxRates, baseEngineInput } = payload;
  const simulationBaseInput = await simulationEngineInput(
    ctx.db,
    baseEngineInput,
    glidePath,
  );
  // No runnable Simulation: strategies show without Success or Stability.
  const hasSimulation = notConfigured === null;

  // Each candidate overrides only withdrawalStrategy/strategyParams, so the household's saved
  // RMD/QCD/routing/order/splits settings apply to all of them.
  const baseDecumulationDefaults = buildDecumulationDefaults(
    { ...settings, fiRate: payload.fiRate },
    { withdrawalTaxPreference: {} },
    distributionTaxRates,
    settingNotes,
  );
  const compared = comparisonRunOn(run, {
    ...simulationBaseInput,
    decumulationDefaults: baseDecumulationDefaults,
    ...saved,
  });
  // Outside the cache: its key can't see a dropped name or the pick run, and a row can predate planStart.
  const uncached = {
    presetLabel: preset.label,
    presetKey: preset.key,
    notes: setupNotes([baseEngineInput], settingNotes),
    planStart: planStartOf(baseEngineInput.asOfDate),
  };

  // The hash holds each setting a run reads, the saved Trials and its input in the saved Tax Mode
  // included.
  const inputHash = hashEngineInput("strategyComparison", {
    baseEngineInput,
    simulationBaseInput,
    simulationInput: compared.engineInput,
    numTrials: compared.run.numTrials,
    savedOverrides: saved,
    decumulationDefaults: baseDecumulationDefaults,
    hasSimulation,
    simulationAssetClasses: simulation.mcAssetClasses,
    simulationCorrelations: simulation.mcCorrelations,
    glidePath,
    inflationRisk: simulation.effectiveInflationRisk,
    returnClampMin: preset.returnClampMin,
    returnClampMax: preset.returnClampMax,
    centreRates: simulation.centreRatesFor(simulationBaseInput),
  });

  return {
    ready: true as const,
    inputHash,
    uncached,
    run,
    compared,
    growthModel,
    notConfigured,
    hasSimulation,
    saved,
    baseEngineInput,
    simulationBaseInput,
    baseDecumulationDefaults,
    userStrategyParams: buildStrategyParams(settings),
    activeStrategy: readStoredStrategy(settings.withdrawalStrategy),
    retirementAge: payload.planWithdrawalsStartAge,
    /** The flat inflation rate the page's Today's $ toggle reads. */
    annualInflation: settings.annualInflation,
    /** Whose ages a plan year names, as the page's Falls Short hover writes them. */
    people: payload.people.map((p) => ({
      name: p.name,
      birthYear: calendarYear(p.dateOfBirth),
    })),
  };
}
