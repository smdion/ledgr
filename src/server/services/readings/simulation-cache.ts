/** A reading gets a cached Simulation run here. The peek reads the cache and starts no run. */
import { computeCoastFireSimulation } from "@/server/services/projection/coast-fire";
import { computeMonteCarloProjection } from "@/server/services/simulation/monte-carlo-projection";
import type { SimulationPresetKey } from "@/lib/constants";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { readProjectionCache } from "@/server/services/projection/projection-cache";
import type { computeStrategyComparison } from "@/server/services/projection/strategy-analysis";
import { strategyComparisonPlan } from "@/server/services/projection/strategy-comparison-plan";

type CoastFireRunInput = Omit<
  Parameters<typeof computeCoastFireSimulation>[1],
  "forceRefresh" | "peekOnly" | "runId"
>;

export type PortfolioRunInput = Omit<
  Parameters<typeof computeMonteCarloProjection>[1],
  "forceRefresh" | "peekOnly" | "runId"
>;

/** The Coast FIRE Simulation's last run for this input, or a null result when none is cached. */
export function peekCoastFireRun(
  ctx: Parameters<typeof computeCoastFireSimulation>[0],
  input: CoastFireRunInput,
) {
  return computeCoastFireSimulation(ctx, { ...input, peekOnly: true });
}

/** The run state of a peek: a cached result with its time ran; none is not run, or not set up. */
export function runStateOf(
  peek: { result: unknown; computedAt: string | null; notConfigured?: unknown },
  preset: SimulationPresetKey,
): RunState {
  if (peek.result && peek.computedAt !== null)
    return { status: "ran", ranAt: peek.computedAt, preset };
  return { status: peek.notConfigured ? "notSetUp" : "notRun" };
}

/** The portfolio Simulation's last run for this input, or a null result when none is cached. */
export function peekPortfolioRun(
  ctx: Parameters<typeof computeMonteCarloProjection>[0],
  input: PortfolioRunInput,
) {
  return computeMonteCarloProjection(ctx, { ...input, peekOnly: true });
}

type ComparisonCtx = Parameters<typeof strategyComparisonPlan>[0];
type ComparisonPlan = Extract<
  Awaited<ReturnType<typeof strategyComparisonPlan>>,
  { ready: true }
>;

/** A comparison as the cache holds it: the page's response without the parts kept outside it. */
type CachedComparison = Omit<
  Extract<
    Awaited<ReturnType<typeof computeStrategyComparison>>,
    { retirementAge: number }
  >,
  keyof ComparisonPlan["uncached"]
>;

/** The strategy comparison the page last ran on this plan, from the cache only. It never runs a
 *  strategy or a Simulation and never writes a result, so with no cached run it says so. */
export async function peekStrategyComparison(
  ctx: ComparisonCtx,
  selection: ProfileSelection | undefined,
) {
  const plan = await strategyComparisonPlan(ctx, { selection });
  if (!plan.ready)
    return { kind: "notSetUp" as const, why: plan.notConfigured };
  const cached = await readProjectionCache<CachedComparison>(
    ctx.db,
    plan.inputHash,
  );
  if (!cached) return { kind: "notRun" as const };
  return {
    kind: "ran" as const,
    ranAt: cached.computedAt.toISOString(),
    comparison: { ...cached.result, ...plan.uncached },
    annualInflation: plan.annualInflation,
    people: plan.people,
  };
}
