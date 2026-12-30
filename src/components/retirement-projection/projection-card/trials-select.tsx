/** The Trials box: the trial count every Simulation runs, saved for the household. */
import { SIMULATION_TRIAL_CHOICES } from "@/lib/pure/simulation/run-settings";
import {
  SIMULATION_RUN_FIELD_NAMES,
  SIMULATION_RUN_SETTINGS_LABELS as LABELS,
} from "@/lib/config/display-labels/simulation-run-settings";
import { LabeledSelect } from "@/components/ui/pill-btn";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { ProjectionState } from "../projection-table-types";

type TrialsSelectProps = {
  state: Pick<ProjectionState, "runSettings" | "updateSimulationRunSettings">;
  /** Why the box can't change, for a viewer. */
  readOnly: string | undefined;
};

export function TrialsSelect({ state, readOnly }: TrialsSelectProps) {
  const { runSettings, updateSimulationRunSettings } = state;
  return (
    <LabeledSelect
      label={SIMULATION_RUN_FIELD_NAMES.numTrials}
      value={runSettings.numTrials}
      onChange={(e) => {
        const picked = Number(e.target.value);
        const numTrials = SIMULATION_TRIAL_CHOICES.find((n) => n === picked);
        if (numTrials) updateSimulationRunSettings.mutate({ numTrials });
      }}
      disabled={readOnly !== undefined}
      title={readOnly ?? LABELS.trialsTitle}
    >
      {SIMULATION_TRIAL_CHOICES.map((n) => (
        <option key={n} value={n}>
          {LABELS.trialsChoice(n)}
        </option>
      ))}
    </LabeledSelect>
  );
}

/** The note when the saved Trials or Tax Mode is one this version can't read. The page shows it
 *  whether or not Adjust, which holds both, is open. */
export function UnreadableRunSettingsNote({
  runSettings,
}: Pick<ProjectionState, "runSettings">) {
  if (runSettings.unreadable.length === 0) return null;
  return (
    <p className={`text-caption print:hidden ${STATUS_COLORS.amber.text}`}>
      {LABELS.unreadable(runSettings.unreadable)}
    </p>
  );
}
