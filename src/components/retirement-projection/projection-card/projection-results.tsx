import type { DollarBasis } from "@/lib/config/enum-values";
import { HELD_HEIGHT_PX, heldMarker } from "@/components/ui/held-heights";
import type { ProjectionState } from "../projection-table-types";
import { McResultsSection } from "../simulation/projection-mc-results";
import { SimulationOffNotice } from "./engine-notices";
import { HeroKpisPanel } from "./hero-panel";
import { ComputeControls } from "./compute-controls";
import { DisplayControls } from "./display-controls";
import { ChartArea } from "./chart-area";
import type { useProjectionReport } from "./use-projection-report";

export function ProjectionResults({
  report,
  state,
  people,
  dollarMode,
  setDollarMode,
}: {
  report: ReturnType<typeof useProjectionReport>;
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
  dollarMode: DollarBasis;
  setDollarMode: (mode: DollarBasis) => void;
}) {
  const {
    engineQuery,
    result,
    engineSettings,
    mcAutoloadEnabled,
    mcPrefetchQuery,
    runMonteCarlo,
    chartView,
    setChartView,
    mcChartPending,
  } = state;
  return (
    <>
      {(engineQuery.isLoading || !!result) && (
        <div className="space-y-4">
          {/* Hero KPIs (headline numbers) — always shown on screen;
                  print-visible only in the "advisor" report tier (basic
                  tier prints just the chart+table). */}
          <HeroKpisPanel
            reportMode={report.reportMode}
            engineQuery={engineQuery}
            state={state}
          />

          {/* MC auto-load disabled notice — only when real data */}
          <SimulationOffNotice
            result={result}
            mcAutoloadEnabled={mcAutoloadEnabled}
            mcPrefetchQuery={mcPrefetchQuery}
            runMonteCarlo={runMonteCarlo}
          />

          {/* The Simulation bar; it holds its place while the engine loads */}
          <div className="print:hidden">
            <McResultsSection state={state} />
          </div>

          {/* The toolbar: Compute (what to run) and Display (how to show it), outside
              the chart; a skeleton at its loaded height while the engine loads. */}
          {engineQuery.isLoading ? (
            <div
              className="bg-surface-sunken animate-pulse rounded-lg [animation-duration:1.8s]"
              style={{ height: HELD_HEIGHT_PX.retirementToolbar }}
            />
          ) : null}

          {result && (
            <div
              className="space-y-2 print:hidden"
              {...heldMarker("retirementToolbar")}
            >
              {/* COMPUTE zone — decisions that change what gets calculated.
                          Scenario is primary; everything else is secondary,
                          below the dashed rule. */}
              <ComputeControls
                state={state}
                result={result}
                engineSettings={engineSettings}
                people={people}
              />

              {/* DISPLAY zone — lenses on results already computed. Chart
                          type is primary, with Dollars beside it; everything
                          else is secondary. */}
              <DisplayControls
                chartView={chartView}
                setChartView={setChartView}
                dollarMode={dollarMode}
                setDollarMode={setDollarMode}
                state={state}
              />
            </div>
          )}

          {/* Chart area — engine skeleton, then real chart (with MC skeleton
                  while MC is pending). Hidden in print for "advisor" mode,
                  which renders its own document. */}
          <ChartArea
            reportMode={report.reportMode}
            engineQuery={engineQuery}
            chartView={chartView}
            state={state}
            mcChartPending={mcChartPending}
          />
        </div>
      )}
    </>
  );
}
