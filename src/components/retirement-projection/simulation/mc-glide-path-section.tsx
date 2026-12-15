import type { SimulationInputs } from "./mc-simulation-types";
import { GlidePathTable } from "./mc-glide-path";
import { SIMULATION_PRESET_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { GROWTH_CARD_HREF } from "@/lib/config/growth-links";

export type GlidePathSectionProps = {
  inputs: SimulationInputs;
};

/** The glide path the run used, read-only; the profile's growth card edits it. */
export function GlidePathSection({ inputs }: GlidePathSectionProps) {
  if (inputs.glidePath.length === 0) return null;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <div className="text-label text-muted font-medium">
          {SIMULATION_PRESET_LABELS[inputs.preset]} glide path (the mix by age)
        </div>
        <a
          href={GROWTH_CARD_HREF}
          className="text-caption text-blue-600 underline hover:text-blue-800"
        >
          Edit
        </a>
      </div>
      <GlidePathTable inputs={inputs} />
    </div>
  );
}
