import type { SimulationInputs } from "./mc-simulation-types";
import { HelpTip } from "@/components/ui/help-tip";
import { CorrelationSourcesAbout } from "./correlation-sources-about";
import { correlationMatrix } from "./correlation-matrix";

export type CorrelationSectionProps = {
  inputs: SimulationInputs;
};

export function CorrelationSection({ inputs }: CorrelationSectionProps) {
  if (inputs.correlations.length === 0) return null;
  return (
    <div>
      <div className="text-label text-muted mb-1 font-medium">
        Asset Class Correlations
        <HelpTip text="How two classes move together in a year: 1 always together, 0 unrelated, -1 always opposite." />
      </div>
      {correlationMatrix(inputs)}
      <CorrelationSourcesAbout sources={inputs.correlationSources} />
    </div>
  );
}
