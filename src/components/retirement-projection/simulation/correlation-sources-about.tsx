import { STATUS_COLORS } from "@/lib/utils/colors";
import type { SimulationInputs } from "./mc-simulation-types";

/** Where the correlation table's values come from: market history, Ledgr's older estimate, or
 *  the household's own numbers. */
export function CorrelationSourcesAbout({
  sources: { history, estimate, own },
}: {
  sources: SimulationInputs["correlationSources"];
}) {
  return (
    <div className={`text-caption mt-1 space-y-1 ${STATUS_COLORS.amber.text}`}>
      {history !== null && (
        <p className="text-muted">
          From market history, {history}. Sources: Methodology.
        </p>
      )}
      {estimate && (
        <p>Ledgr&apos;s older estimates: yours don&apos;t fit the new ones.</p>
      )}
      {own.length > 0 && (
        <p>Your own numbers: {own.map((p) => p.join(" with ")).join(", ")}.</p>
      )}
    </div>
  );
}
