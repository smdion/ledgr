/** The strategy comparison reading's input: the comparison the page last ran, from the cache
 *  only, so the chat never starts a strategy run or a Simulation. */
import type { ProfileSelection } from "@/lib/pure/household/profile-selection.schema";
import { strategyComparisonReadingOf } from "@/lib/pure/retirement/strategy-comparison-reading";
import { readProjectionCache } from "@/server/services/projection/projection-cache";
import type { computeStrategyComparison } from "@/server/services/projection/strategy-analysis";
import { strategyComparisonPlan } from "@/server/services/projection/strategy-comparison-plan";

type Ctx = Parameters<typeof strategyComparisonPlan>[0];
type Plan = Extract<
  Awaited<ReturnType<typeof strategyComparisonPlan>>,
  { ready: true }
>;

/** A comparison as the cache holds it: the page's response without the parts kept outside it. */
type CachedResult = Omit<
  Extract<
    Awaited<ReturnType<typeof computeStrategyComparison>>,
    { retirementAge: number }
  >,
  keyof Plan["uncached"]
>;

/** The comparison the page last ran on this plan, from the cache only. It never runs a strategy
 *  or a Simulation and never writes a result, so with no cached run it says so. */
async function cachedStrategyComparison(
  ctx: Ctx,
  selection: ProfileSelection | undefined,
) {
  const plan = await strategyComparisonPlan(ctx, { selection });
  if (!plan.ready)
    return { kind: "notSetUp" as const, why: plan.notConfigured };
  const cached = await readProjectionCache<CachedResult>(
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

/** With no selection, the active profiles'. */
export async function strategyComparisonReading(
  ctx: Ctx,
  selection?: ProfileSelection,
) {
  return strategyComparisonReadingOf(
    await cachedStrategyComparison(ctx, selection),
    ctx.scope.asOf.toISOString(),
  );
}
