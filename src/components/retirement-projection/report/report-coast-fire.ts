import type { ReportCoastFire } from "@/lib/pure/advice/report/executive-summary";
import type { ProjectionState } from "../projection-table-types";

/** The Coast FIRE reading the Retirement card words, for the advisor report. */
export function reportCoastFire(state: ProjectionState): ReportCoastFire {
  return { sentence: state.coastFireQuery.data?.sentence ?? "" };
}
