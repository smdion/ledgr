import dynamic from "next/dynamic";
import { SlidePanel } from "@/components/ui/slide-panel";
import { ValidationContent } from "@/components/methodology/validation-content";
import { SimulationAssumptions } from "@/components/retirement-projection/simulation/mc-simulation-assumptions";
import type { DollarBasis } from "@/lib/config/enum-values";
import { hasPermission, useUser } from "@/lib/context/user-context";
import { simulationDollars } from "@/lib/pure/simulation/dollars";
import type { ProjectionState } from "../projection-table-types";

// The methodology write-ups load only when their slide panel opens.
const MethodologyContent = dynamic(() =>
  import("@/components/methodology/methodology-content").then((m) => ({
    default: m.MethodologyContent,
  })),
);
const AccumulationMethodologyContent = dynamic(() =>
  import("@/components/methodology/accumulation-content").then((m) => ({
    default: m.AccumulationMethodologyContent,
  })),
);
const DecumulationMethodologyContent = dynamic(() =>
  import("@/components/methodology/decumulation-content").then((m) => ({
    default: m.DecumulationMethodologyContent,
  })),
);

export function ProjectionSlidePanels({
  state,
  dollarMode,
}: {
  state: ProjectionState;
  dollarMode: DollarBasis;
}) {
  const {
    showMethodology,
    setShowMethodology,
    showAccumMethodology,
    setShowAccumMethodology,
    showDecumMethodology,
    setShowDecumMethodology,
    showValidation,
    setShowValidation,
    showAssumptions,
    setShowAssumptions,
    mcQuery,
  } = state;
  // The assumption saves' own permission; with no callback the panel shows no edit control.
  const canEdit = hasPermission(useUser(), "scenario");
  const ifCanEdit = <Save,>(save: Save) => (canEdit ? save : undefined);
  return (
    <>
      <SlidePanel
        isOpen={showMethodology}
        onClose={() => setShowMethodology(false)}
        title="Simulation Methodology"
      >
        <MethodologyContent />
      </SlidePanel>
      <SlidePanel
        isOpen={showAccumMethodology}
        onClose={() => setShowAccumMethodology(false)}
        title="Accumulation Methodology"
      >
        <AccumulationMethodologyContent />
      </SlidePanel>
      <SlidePanel
        isOpen={showDecumMethodology}
        onClose={() => setShowDecumMethodology(false)}
        title="Decumulation Methodology"
      >
        <DecumulationMethodologyContent />
      </SlidePanel>
      <SlidePanel
        isOpen={showValidation}
        onClose={() => setShowValidation(false)}
        title="Why Trust These Numbers?"
      >
        <ValidationContent />
      </SlidePanel>
      <SlidePanel
        isOpen={showAssumptions}
        onClose={() => setShowAssumptions(false)}
        title="Simulation Assumptions"
      >
        {mcQuery.data?.result && "simulationInputs" in mcQuery.data && (
          <SimulationAssumptions
            firstBand={mcQuery.data.result.percentileBands[0]}
            inputs={mcQuery.data.simulationInputs}
            numTrials={mcQuery.data.result.numTrials}
            people={state.planPeople}
            onAssetClassOverridesChange={ifCanEdit((changes) =>
              state.updateAssetClassOverrides.mutate(changes),
            )}
            assetClassOverrides={
              mcQuery.data.savedOverrides.assetClassOverrides
            }
            fanBandRange={state.fanBandRange}
            onInflationRiskChange={ifCanEdit((stdDev) =>
              state.updateInflationOverrides.mutate({ stdDev }),
            )}
            onClampBoundsChange={ifCanEdit((min, max) =>
              state.updateClampBounds.mutate({
                preset: "custom",
                returnClampMin: min,
                returnClampMax: max,
              }),
            )}
            outcomeDistribution={{
              dollarMode,
              ...simulationDollars(mcQuery.data.result, dollarMode),
              sustainableWithdrawalPV:
                mcQuery.data.result.distributions.sustainableWithdrawalPV,
              computeTimeMs: mcQuery.data.result.computeTimeMs,
            }}
          />
        )}
      </SlidePanel>
    </>
  );
}
