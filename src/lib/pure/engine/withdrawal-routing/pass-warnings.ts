/** A year's routing notes across its passes: each is the year's, not a pass's. */
import type { RouteResult } from "./types";
import { pastTargetWarning } from "./caps";
import { roundToCents, sumBy } from "../../../utils/math";

type Warnings = RouteResult["warnings"];

/** An earlier pass's warnings once a later pass routes what it left: its
 *  Traditional cap notes go, so only the last pass says what a cap held
 *  back. */
export function withoutUnmetWarning(warnings: Warnings): Warnings {
  return warnings.filter((w) => w.kind !== "traditional-cap-unmet");
}

/** Two passes' notes as one year's: the amounts past the bracket target add up to one
 *  note, and a note about the household's own splits, the same in every pass, is said once.
 *  A withdrawal cap's note names one account, and a spent cap can't note itself again. */
export function warningsAcrossPasses(
  first: Warnings,
  later: Warnings,
): Warnings {
  const said = withoutUnmetWarning(first);
  const past = [...said, ...later].flatMap((w) =>
    w.kind === "past-bracket-target" ? [w.amount] : [],
  );
  const others = later.filter(
    (w) =>
      w.kind === "withdrawal-capped" ||
      !said.some((earlier) => earlier.kind === w.kind),
  );
  return [
    ...[...said, ...others].filter((w) => w.kind !== "past-bracket-target"),
    ...(past.length > 0
      ? [pastTargetWarning(roundToCents(sumBy(past, (amount) => amount)))]
      : []),
  ];
}
