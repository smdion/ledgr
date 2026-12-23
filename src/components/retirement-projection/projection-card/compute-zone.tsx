import { HelpTip } from "@/components/ui/help-tip";
import {
  COAST_FIRE_RUN_LABELS,
  scenarioHelpLines,
  type CoastFireScenarioRun,
} from "@/lib/config/display-labels/coast-fire-run";
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";
import type { ProjectionState } from "../projection-table-types";

const PILL = { size: "lg", tone: "compute" } as const;

export function ScenarioPills({
  coastFireAvailable,
  retired,
  ageLabel,
  coastFireRun,
  projectionView,
  setProjectionView,
}: {
  coastFireAvailable: boolean;
  retired: boolean;
  ageLabel: ProjectionState["ageLabel"];
  coastFireRun: CoastFireScenarioRun;
  projectionView: ProjectionState["projectionView"];
  setProjectionView: ProjectionState["setProjectionView"];
}) {
  const todayOff = COAST_FIRE_RUN_LABELS.todayOff(coastFireRun, retired);
  return (
    <LabeledPillGroup
      label={COAST_FIRE_RUN_LABELS.stopSavingGroup}
      size="lg"
      helpTip={
        <HelpTip maxWidth={380} lines={scenarioHelpLines(coastFireAvailable)} />
      }
    >
      <PillBtn
        {...PILL}
        active={projectionView === "baseline"}
        onClick={() => setProjectionView("baseline")}
        label={COAST_FIRE_RUN_LABELS.stopAtRetirement(retired)}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFire"}
        onClick={() => setProjectionView("coastFire")}
        label={COAST_FIRE_RUN_LABELS.scenario(coastFireRun, ageLabel)}
        disabled={!coastFireAvailable}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFireToday"}
        onClick={() => setProjectionView("coastFireToday")}
        label={COAST_FIRE_RUN_LABELS.stopToday}
        disabled={!coastFireAvailable || todayOff !== undefined}
        title={todayOff}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFireCustom"}
        onClick={() => setProjectionView("coastFireCustom")}
        label={COAST_FIRE_RUN_LABELS.stopAtPickedAge}
      />
    </LabeledPillGroup>
  );
}
