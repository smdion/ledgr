/** The toolbar's Compute zone: what gets run. */
import { ControlZone, ZoneSecondaryRow } from "@/components/ui/control-zone";
import { coastFireScenario } from "@/lib/pure/retirement/coast-fire-headline";
import type { ProjectionState } from "../projection-table-types";
import { coastFireBaselineRetired } from "../simulation-line-view";
import { ScenarioPills, type StopSavingAnswers } from "./compute-zone";
import { CoastFireCustomAge } from "./coast-fire-custom-age";
import { PersonViewPills } from "./person-view-pills";
import { SimulationSettings } from "./simulation-settings";

export const stopSavingAnswers = (
  state: Pick<
    ProjectionState,
    "coastFireQuery" | "coastFireSimulationQuery" | "ageLabel"
  >,
): StopSavingAnswers => ({
  retired: coastFireBaselineRetired(state.coastFireQuery.data?.baselineAnswer),
  ageLabel: state.ageLabel,
  coastFireRun: coastFireScenario(state.coastFireSimulationQuery.data?.result),
});

export function ComputeControls({
  state,
  result,
  engineSettings,
  people,
}: {
  state: ProjectionState;
  result: NonNullable<ProjectionState["result"]>;
  engineSettings: NonNullable<ProjectionState["engineSettings"]>;
  people: { id: number; name: string }[] | undefined;
}) {
  const { projectionMode, projectionView, setProjectionView } = state;
  const isSimulation = projectionMode === "monteCarlo";
  return (
    <ControlZone tone="compute" title="Compute" why="what gets run">
      <ScenarioPills
        coastFireAvailable={state.coastFireAge != null}
        {...stopSavingAnswers(state)}
        projectionView={projectionView}
        setProjectionView={setProjectionView}
      />
      {projectionView === "coastFireCustom" && (
        <CoastFireCustomAge
          state={state}
          result={result}
          engineSettings={engineSettings}
        />
      )}
      <ZoneSecondaryRow>
        <PersonViewPills state={state} people={people} />
        {isSimulation && <SimulationSettings state={state} />}
      </ZoneSecondaryRow>
    </ControlZone>
  );
}
