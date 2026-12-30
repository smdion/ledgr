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
import { ShowingLine, type SavedPicks } from "./showing-line";
import { UnreadableRunSettingsNote } from "./trials-select";
import type { useProjectionReport } from "./use-projection-report";

type ProjectionResultsProps = {
  report: ReturnType<typeof useProjectionReport>;
  state: ProjectionState;
  people: { id: number; name: string }[] | undefined;
  dollarMode: DollarBasis;
  setDollarMode: (mode: DollarBasis) => void;
  /** The Portfolio Snapshot picker and the Profile panel, first in Adjust. */
  savedSettings?: ReactNode;
  /** What those are set to, for the showing line. */
  savedPicks?: SavedPicks;
  adjustOpen: boolean;
  onToggleAdjust: () => void;
};

/** The headline cards and the chart, with every setting behind Adjust between them; then the
 *  Simulation bar and the print links. Notes, warnings and errors never sit behind Adjust. */
export function ProjectionResults({
  report,
  adjustOpen,
  onToggleAdjust,
  savedSettings,
  savedPicks,
  ...settings
}: ProjectionResultsProps) {
  const { state, people, dollarMode } = settings;
  const { engineQuery, result, chartView } = state;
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
      {/* Whatever the engine's state: a setting may be what it is missing. */}
      <ShowingLine
        state={state}
        people={people}
        dollarMode={dollarMode}
        picks={savedPicks}
        open={adjustOpen}
        onToggle={onToggleAdjust}
      />
      <UnreadableRunSettingsNote runSettings={state.runSettings} />
      {adjustOpen && (
        <>
          {savedSettings}
          <RunSettings {...settings} />
        </>
      )}
      {shown && (
        <>
          <SimulationOffNotice
            result={result}
            mcAutoloadEnabled={state.mcAutoloadEnabled}
            mcPrefetchQuery={state.mcPrefetchQuery}
            runMonteCarlo={state.runMonteCarlo}
          />

          {/* The chart; hidden in print in the advisor tier, which prints its own document. */}
          <ChartArea
            reportMode={report.reportMode}
            engineQuery={engineQuery}
            chartView={chartView}
            state={state}
            mcChartPending={state.mcChartPending}
          />

          {/* The Simulation bar; it holds its place while the engine loads */}
          <div className="print:hidden">
            <McResultsSection state={state} />
          </div>
        </>
      )}
      <PrintLinks state={state} report={report} />
    </div>
  );
}

/** Compute (what to run) and Display (how to show it); a skeleton at their loaded height while
 *  the engine loads, and nothing when it gave no result. */
function RunSettings({
  state,
  people,
  dollarMode,
  setDollarMode,
}: Pick<
  ProjectionResultsProps,
  "state" | "people" | "dollarMode" | "setDollarMode"
>) {
  const { engineQuery, result, engineSettings } = state;
  if (engineQuery.isLoading)
    return (
      <div
        className="bg-surface-sunken animate-pulse rounded-lg [animation-duration:1.8s]"
        style={{ height: HELD_HEIGHT_PX.retirementToolbar }}
      />
    );
  if (!result) return null;
  return (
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
        chartView={state.chartView}
        setChartView={state.setChartView}
        dollarMode={dollarMode}
        setDollarMode={setDollarMode}
        state={state}
      />
    </div>
  );
}
