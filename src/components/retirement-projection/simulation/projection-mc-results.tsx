"use client";
/** Monte Carlo results — loading spinner, errors, warnings and compact summary bar. */
import { useClearProjectionCache } from "./use-clear-projection-cache";
import { EngineWarnings } from "../engine-warnings";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";
import type { ProjectionState } from "../projection-table-types";
import { SimulationBar } from "./mc-simulation-bar";
import { HELD_HEIGHT_PX, heldMarker } from "@/components/ui/held-heights";
import { Callout } from "@/components/ui/callout";
import { QueryBoundary } from "@/components/ui/query-boundary";

/** Errors, warnings and the summary bar; while the engine or the Simulation loads, a blank holds the bar's loaded height. */
export function McResultsSection({ state }: { state: ProjectionState }) {
  const {
    result,
    projectionMode,
    simulationLoading,
    mcQuery,
    setShowAssumptions,
    runMonteCarlo,
    isRerunning,
    clearProjectionCacheMutation,
    deflate,
    dollarMode,
    planYearOf,
    yearOfAge,
  } = state;
  const handleClearCache = useClearProjectionCache(
    clearProjectionCacheMutation,
  );
  const notConfigured =
    mcQuery.data && "notConfigured" in mcQuery.data
      ? mcQuery.data.notConfigured
      : null;

  if (projectionMode !== "monteCarlo") return null;
  const holding = simulationLoading || !result;
  const mark = socialSecurityMark(state.enginePerPersonSettings ?? []);
  // Stopping today has a run of its own; the Coast FIRE card shows its search's failure.
  const runs =
    state.projectionView === "coastFireToday"
      ? [mcQuery, state.todayRunQuery]
      : [mcQuery];

  return (
    <div className="space-y-3">
      {holding && (
        <div style={{ height: HELD_HEIGHT_PX.retirementSimulationBar }} />
      )}
      {runs.some((run) => run.error) && (
        <div className="py-4">
          <QueryBoundary query={runs} what="the Simulation" fallback={null} />
        </div>
      )}
      {notConfigured && !holding && (
        <Callout tone="warn">
          {SIMULATION_NOT_CONFIGURED_MESSAGE[notConfigured]}
        </Callout>
      )}
      {mcQuery.data?.result && !holding && (
        <>
          {/* The headline cards above show the Social Security mark: each note once. */}
          <EngineWarnings
            warnings={mcQuery.data.result.warnings.filter((w) => w !== mark)}
          />
          <div {...heldMarker("retirementSimulationBar")}>
            <SimulationBar
              si={mcQuery.data.simulationInputs}
              mcr={mcQuery.data.result}
              result={result}
              deflate={deflate}
              dollarMode={dollarMode}
              handleRerun={state.mcAutoloadEnabled ? undefined : runMonteCarlo}
              isRerunning={isRerunning}
              handleClearCache={handleClearCache}
              clearProjectionCacheMutation={clearProjectionCacheMutation}
              setShowAssumptions={setShowAssumptions}
              lastYear={planYearOf(
                yearOfAge(mcQuery.data.simulationInputs.endAge),
              )}
            />
          </div>
        </>
      )}
      {!mcQuery.data?.result && !holding && !mcQuery.error && (
        <div className="text-muted py-4 text-sm">
          No simulation data available. Ensure asset classes and glide path are
          configured.
        </div>
      )}
    </div>
  );
}
