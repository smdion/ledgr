/** The toolbar's simulation settings: trials and tax mode. The Profile settings band shows the
 *  growth and glide path. */
import { HelpTip } from "@/components/ui/help-tip";
import { PillBtn, LabeledPillGroup, LabeledSelect } from "../pill-btn";
import type { ProjectionState } from "../projection-table-types";

export function SimulationSettings({ state }: { state: ProjectionState }) {
  const {
    simulationTrials,
    setSimulationTrials,
    simulationTaxMode,
    setSimulationTaxMode,
    setShowMethodology,
  } = state;
  return (
    <>
      <LabeledSelect
        label="Trials"
        value={simulationTrials}
        onChange={(e) => setSimulationTrials(Number(e.target.value))}
        title="Number of simulation trials"
      >
        <option value={500}>500</option>
        <option value={1000}>1,000</option>
        <option value={2500}>2,500</option>
        <option value={5000}>5,000</option>
      </LabeledSelect>
      <LabeledPillGroup
        label="Tax Mode"
        helpTip={
          <HelpTip
            maxWidth={360}
            lines={[
              <span key="simple">
                <strong className="text-blue-300">Simple</strong> — Single
                portfolio, no tax. Comparable to cFIREsim/FireCalc.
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
        <PillBtn
          active={simulationTaxMode === "simple"}
          onClick={() => setSimulationTaxMode("simple")}
          label="Simple"
        />
        <PillBtn
          active={simulationTaxMode === "advanced"}
          onClick={() => setSimulationTaxMode("advanced")}
          label="Advanced"
        />
      </LabeledPillGroup>
      <button
        type="button"
        onClick={() => setShowMethodology(true)}
        className="text-caption whitespace-nowrap text-blue-500 underline hover:text-blue-600"
      >
        How does this work?
      </button>
    </>
  );
}
