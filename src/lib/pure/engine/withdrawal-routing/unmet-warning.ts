/** The Traditional cap's unmet notes across routing passes. */
import type { RouteResult } from "./types";

/** An earlier pass's warnings once a later pass routes what it left: its
 *  Traditional cap notes go, so only the last pass says what a cap held
 *  back. A year's unmet need is the year's, not a pass's. */
export function withoutUnmetWarning(
  warnings: RouteResult["warnings"],
): RouteResult["warnings"] {
  return warnings.filter(
    (w) => typeof w === "string" || w.kind !== "traditional-cap-unmet",
  );
}
