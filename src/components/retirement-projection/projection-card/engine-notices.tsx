import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { Callout } from "@/components/ui/callout";
import type { ProjectionState } from "../projection-table-types";
export function EngineNotices({
  engineQuery,
}: {
  engineQuery: ProjectionState["engineQuery"];
}) {
  return (
    <>
      {engineQuery.error && (
        <Callout tone="error">
          Failed to run engine: {engineQuery.error.message}
        </Callout>
      )}
      {engineQuery.data && "notConfigured" in engineQuery.data && (
        <NotConfiguredNotice reason={engineQuery.data.notConfigured} />
      )}
    </>
  );
}

export function SimulationOffNotice({
  result,
  mcAutoloadEnabled,
  mcPrefetchQuery,
  runMonteCarlo,
}: {
  result: ProjectionState["result"];
  mcAutoloadEnabled: ProjectionState["mcAutoloadEnabled"];
  mcPrefetchQuery: ProjectionState["mcPrefetchQuery"];
  runMonteCarlo: ProjectionState["runMonteCarlo"];
}) {
  return (
    <>
      {result && !mcAutoloadEnabled && !mcPrefetchQuery.data && (
        <div className="border-subtle bg-surface-sunken flex items-center justify-between rounded-lg border px-3 py-2 print:hidden">
          <span className="text-muted text-xs">
            The Simulation does not run by itself — chart bands unavailable.
          </span>
          <button
            onClick={() => runMonteCarlo()}
            className="text-xs font-medium text-blue-500 hover:text-blue-400"
          >
            Run Simulation
          </button>
        </div>
      )}
    </>
  );
}
