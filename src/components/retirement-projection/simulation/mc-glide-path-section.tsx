import type { SimulationInputs } from "./mc-simulation-types";
import { GlidePathTable } from "./mc-glide-path";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { glidePathMixHref } from "@/lib/config/growth-links";

export type GlidePathSectionProps = {
  inputs: SimulationInputs;
};

/** The glide path the run used, read-only; Edit opens where its mix is edited. */
export function GlidePathSection({ inputs }: GlidePathSectionProps) {
  if (inputs.glidePath.length === 0) return null;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <div className="text-label text-muted font-medium">
          {SIMULATION_PRESET_LABELS[inputs.preset]} glide path (the mix by age)
        </div>
        <a
          href={glidePathMixHref(inputs.preset)}
          className="text-caption text-blue-600 underline hover:text-blue-800"
        >
          Edit
        </a>
      </div>
      <GlidePathTable inputs={inputs} />
    </div>
  );
}
