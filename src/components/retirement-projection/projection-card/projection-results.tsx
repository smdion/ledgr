import type { ReactNode } from "react";
import type { DollarBasis } from "@/lib/config/enum-values";
import { HELD_HEIGHT_PX, heldMarker } from "@/components/ui/held-heights";
import type { ProjectionState } from "../projection-table-types";
import { McResultsSection } from "../simulation/projection-mc-results";
import { SimulationOffNotice } from "./engine-notices";
import { HeroKpisPanel } from "./hero-panel";
import { ComputeControls } from "./compute-controls";
import { DisplayControls } from "./display-controls";
import { ChartArea } from "./chart-area";
import { PrintLinks } from "./print-links";
import type { useProjectionReport } from "./use-projection-report";

/** The headline cards, the Profile panel and the print links, then the Simulation bar, the
 *  Compute and Display zones and the chart. */
export function ProjectionResults({
  report,
  state,
  people,
  dollarMode,
  setDollarMode,
  profile,
}: {
  report: ReturnType<typeof useProjectionReport>;
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
  dollarMode: DollarBasis;
  setDollarMode: (mode: DollarBasis) => void;
  /** The Profile panel, shown under the headline cards whatever the engine's state. */
  profile?: ReactNode;
}) {
  const { engineQuery, result, engineSettings, chartView, setChartView } =
    state;
  const shown = engineQuery.isLoading || !!result;
  return (
    <div className="space-y-4">
      {/* Headline cards: on screen always, in print only in the advisor tier. */}
      {shown && (
        <HeroKpisPanel
          reportMode={report.reportMode}
          engineQuery={engineQuery}
          state={state}
        />
      )}
      {profile}
      <PrintLinks state={state} report={report} />
      {shown && (
        <>
          <SimulationOffNotice
            result={result}
            mcAutoloadEnabled={state.mcAutoloadEnabled}
            mcPrefetchQuery={state.mcPrefetchQuery}
            runMonteCarlo={state.runMonteCarlo}
          />

          {/* The Simulation bar; it holds its place while the engine loads */}
          <div className="print:hidden">
            <McResultsSection state={state} />
          </div>

          {/* Compute (what to run) and Display (how to show it); a skeleton at their
              loaded height while the engine loads. */}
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
              <ComputeControls
                state={state}
                result={result}
                engineSettings={engineSettings}
                people={people}
              />
              <DisplayControls
                chartView={chartView}
                setChartView={setChartView}
                dollarMode={dollarMode}
                setDollarMode={setDollarMode}
                state={state}
              />
            </div>
          )}

          {/* The chart; hidden in print in the advisor tier, which prints its own document. */}
          <ChartArea
            reportMode={report.reportMode}
            engineQuery={engineQuery}
            chartView={chartView}
            state={state}
            mcChartPending={state.mcChartPending}
          />
        </>
      )}
    </div>
  );
}
