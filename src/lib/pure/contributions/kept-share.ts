import { roundToCents, safeDivide } from "@/lib/utils/math";
import type { CappedContribution } from "./contribution-caps";

/** The share of a row's configured money still to come (`toCome`) its contribution caps keep (1 when
 *  none is to come: nothing is left to cut). */
export function keptShare(
  cap: Pick<CappedContribution, "cappedAnnual" | "moneyIn" | "overBy">,
  toCome: number,
): number {
  if (cap.overBy <= 0) return 1;
  const kept = Math.max(0, cap.cappedAnnual - cap.moneyIn);
  return Math.min(1, safeDivide(kept, roundToCents(toCome), 1));
}
