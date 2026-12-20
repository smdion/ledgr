import { CORRELATION_YEARS } from "@/lib/config/class-correlations";
import type { SimulationInputs } from "./mc-simulation-types";

/** Where the correlation table's values come from: market history, Ledgr's older estimate, or
 *  the household's own numbers. */
export function CorrelationSourcesAbout({
  sources: { history, estimate, own },
}: {
  sources: SimulationInputs["correlationSources"];
}) {
  return (
    <div className="mt-1 space-y-1">
      {history && (
        <p className="text-caption text-muted">
          Worked out by Ledgr from market history, {CORRELATION_YEARS}. The
          Methodology page lists the sources.
        </p>
      )}
      {estimate && (
        <p className="text-caption text-amber-700">
          Ledgr&apos;s older estimates. The newer ones don&apos;t fit together
          with your own numbers.
        </p>
      )}
      {own.length > 0 && (
        <p className="text-caption text-amber-700">
          Your own numbers: {own.map(([a, b]) => `${a} with ${b}`).join(", ")}.
        </p>
      )}
    </div>
  );
}
