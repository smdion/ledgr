/** An IRA limit reduced inside an income phase-out: the Roth IRA's and the Traditional deduction's
 *  work the same way (IRC 408A(c)(3)(A), 219(g)(2)). */
import {
  IRA_REDUCED_LIMIT_FLOOR,
  IRA_REDUCED_LIMIT_ROUNDING,
} from "@/lib/config/tax-params";
import { roundToCents } from "@/lib/utils/math";

export type PhaseOutRange = { start: number; end: number };

/** A range from its two rows in the year's tax data; null when either is missing. */
export function phaseOutRange(
  limits: Readonly<Record<string, number>>,
  keys: { start: string; end: string },
): PhaseOutRange | null {
  const start = limits[keys.start];
  const end = limits[keys.end];
  return start !== undefined && end !== undefined ? { start, end } : null;
}

/** What `income` leaves of the limit `base`: for a Roth IRA the smaller of the IRA limit and pay
 *  (Pub 590-A Worksheet 2-2), for the Traditional deduction the IRA limit (219(g)(1)). */
export function reducedIraLimit(
  income: number,
  phaseOut: PhaseOutRange,
  base: number,
): number {
  if (base <= 0) return 0;
  if (income <= phaseOut.start) return base;
  if (income >= phaseOut.end) return 0;
  const reduction =
    (base * (income - phaseOut.start)) / (phaseOut.end - phaseOut.start);
  // Round UP to the next $10 (cents first, so float error can't add $10);
  // any amount above $0 and under $200 becomes $200.
  const step = IRA_REDUCED_LIMIT_ROUNDING;
  const allowed = Math.ceil(roundToCents(base - reduction) / step) * step;
  return allowed > 0
    ? Math.min(base, Math.max(allowed, IRA_REDUCED_LIMIT_FLOOR))
    : 0;
}
