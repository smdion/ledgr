/** The two print links under the chart and the Simulation bar. They show disabled while the engine loads, so
 *  the page below stays put. */
import { Button } from "@/components/ui/button";
import type { ProjectionState } from "../projection-table-types";
import type { useProjectionReport } from "./use-projection-report";

export function PrintLinks({
  state,
  report,
}: {
  state: ProjectionState;
  report: ReturnType<typeof useProjectionReport>;
}) {
  const { result } = state;
  if (!result && !state.engineQuery.isLoading) return null;
  return (
    <div className="flex items-center gap-1 print:hidden">
      <Button
        variant="ghost"
        size="xs"
        disabled={!result}
        onClick={() => report.handlePrint("basic")}
        className="text-caption underline"
      >
        Print Chart &amp; Table
      </Button>
      <Button
        variant="ghost"
        size="xs"
        disabled={!result}
        onClick={report.handlePrintAdvisor}
        className="text-caption underline"
      >
        Print Full Report
      </Button>
    </div>
  );
}
