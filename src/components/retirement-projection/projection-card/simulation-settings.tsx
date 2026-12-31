/** The toolbar's simulation settings: trials and tax mode, saved for the household. The Profile
 *  settings band shows the growth and glide path. */
import { HelpTip } from "@/components/ui/help-tip";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { SIMULATION_RUN_SETTINGS_LABELS as LABELS } from "@/lib/config/display-labels/simulation-run-settings";
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";
import { TextAction } from "@/components/ui/text-action";
import type { ProjectionState } from "../projection-table-types";
import type { SimulationTaxMode } from "@/lib/constants/simulation-tax-modes";
import { TrialsSelect } from "./trials-select";

export function SimulationSettings({ state }: { state: ProjectionState }) {
  const { runSettings, updateSimulationRunSettings, setShowMethodology } =
    state;
  const canEdit = isAdmin(useUser());
  const readOnly = canEdit ? undefined : LABELS.readOnly;
  const pill = (taxMode: SimulationTaxMode, label: string) => (
    <PillBtn
      active={runSettings.taxMode === taxMode}
      onClick={() => updateSimulationRunSettings.mutate({ taxMode })}
      disabled={!canEdit}
      title={readOnly}
      label={label}
    />
  );
  return (
    <>
      <TrialsSelect state={state} readOnly={readOnly} />
      <LabeledPillGroup
        label="Tax Mode"
        helpTip={
          <HelpTip
            maxWidth={360}
            lines={[
              <span key="simple">
                <strong className="text-blue-300">Simple</strong> — Single
                balance, no tax. Comparable to cFIREsim/FireCalc.
              </span>,
              <span key="advanced">
                <strong className="text-orange-300">Advanced</strong> — Full
                multi-account tax-aware simulation with gross-up and bracket
                filling.
              </span>,
            ]}
          />
        }
      >
        {pill("simple", LABELS.taxModes.simple)}
        {pill("advanced", LABELS.taxModes.advanced)}
      </LabeledPillGroup>
      <TextAction
        tone="link"
        onClick={() => setShowMethodology(true)}
        className="whitespace-nowrap"
      >
        How does this work?
      </TextAction>
    </>
  );
}
