import { HelpTip } from "@/components/ui/help-tip";
import {
  COAST_FIRE_RUN_LABELS,
  scenarioHelpLines,
  type CoastFireScenarioRun,
} from "@/lib/config/display-labels/coast-fire-run";
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";
import type { ProjectionState } from "../projection-table-types";
import type { ProjectionView } from "../simulation-line-view";

const PILL = { size: "lg", tone: "compute" } as const;

/** What the Stop saving choices' names depend on. */
export type StopSavingAnswers = {
  retired: boolean;
  ageLabel: ProjectionState["ageLabel"];
  coastFireRun: CoastFireScenarioRun;
};

/** Each Stop saving choice's name: its button's, and the showing line's. */
export const stopSavingLabels = ({
  retired,
  ageLabel,
  coastFireRun,
}: StopSavingAnswers): Record<ProjectionView, string> => ({
  baseline: COAST_FIRE_RUN_LABELS.stopAtRetirement(retired),
  coastFire: COAST_FIRE_RUN_LABELS.scenario(coastFireRun, ageLabel),
  coastFireToday: COAST_FIRE_RUN_LABELS.stopToday,
  coastFireCustom: COAST_FIRE_RUN_LABELS.stopAtPickedAge,
});

export function ScenarioPills({
  coastFireAvailable,
  projectionView,
  setProjectionView,
  ...answers
}: StopSavingAnswers & {
  coastFireAvailable: boolean;
  projectionView: ProjectionState["projectionView"];
  setProjectionView: ProjectionState["setProjectionView"];
}) {
  const labels = stopSavingLabels(answers);
  const todayOff = COAST_FIRE_RUN_LABELS.todayOff(
    answers.coastFireRun,
    answers.retired,
  );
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
        label={labels.baseline}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFire"}
        onClick={() => setProjectionView("coastFire")}
        label={labels.coastFire}
        disabled={!coastFireAvailable}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFireToday"}
        onClick={() => setProjectionView("coastFireToday")}
        label={labels.coastFireToday}
        disabled={!coastFireAvailable || todayOff !== undefined}
        title={todayOff}
      />
      <PillBtn
        {...PILL}
        active={projectionView === "coastFireCustom"}
        onClick={() => setProjectionView("coastFireCustom")}
        label={labels.coastFireCustom}
      />
    </LabeledPillGroup>
  );
}
