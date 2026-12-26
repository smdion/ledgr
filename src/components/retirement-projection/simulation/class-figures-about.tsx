import { PublishedSource } from "@/components/growth/published-source";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { SimulationInputs } from "./mc-simulation-types";

/** Where the asset class table's figures come from: the published forecast, and the classes that
 *  hold the household's own numbers. */
export function ClassFiguresAbout({
  figures: { published, own },
}: {
  figures: SimulationInputs["classFigures"];
}) {
  return (
    <div className="mt-1 space-y-1">
      {published && <PublishedSource source={published} />}
      {own.length > 0 && (
        <p className={`text-caption ${STATUS_COLORS.amber.text}`}>
          Your own numbers: {own.join(", ")}.
        </p>
      )}
    </div>
  );
}
