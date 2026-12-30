/** The retirement-rate ceiling on a working year's contribution slots. */
import { roundToCents, sumBy } from "../../../utils/math";
import { remainingRoom } from "../contribution-routing";
import type { AccumulationSlot } from "../types/routing";
import type { resolveAccumulationConfig } from "../override-resolution";
import {
  retirementRateCeiling,
  type ContributionState,
} from "@/lib/pure/contributions/contribution-state";

/** A slot's Portfolio money; none unless a spec put it there. */
export const portfolioPart = (slot: AccumulationSlot) =>
  slot.portfolioContrib ?? 0;

/** Scales the spec slots' retirement money down to the rate an override set for the year, in
 *  place. Returns the scale (null under the ceiling). */
export function applyRateCeiling(
  slots: AccumulationSlot[],
  contribution: ContributionState,
  projectedSalary: number,
  config: ReturnType<typeof resolveAccumulationConfig>,
  proRate: number,
): number | null {
  // Only a rate an override sets (or a pause) caps the year. It caps retirement money only;
  // Portfolio-parented specs keep their amounts, so adding Portfolio savings never shrinks a 401(k).
  if (!config.contributionRateSet && contribution.kind !== "paused")
    return null;
  const retirementTotal = roundToCents(
    sumBy(slots, (s) => s.employeeContrib - portfolioPart(s)),
  );
  const rateCeiling = retirementRateCeiling(
    contribution,
    roundToCents(
      projectedSalary * Math.max(0, config.contributionRate) * proRate,
    ),
  );
  if (rateCeiling.kind === "at" && retirementTotal > rateCeiling.amount) {
    const scale = rateCeiling.amount / retirementTotal;
    // Portfolio money kept, the rest (Retirement's) scaled. Only a brokerage holds any, and all
    // of a brokerage's money is in `traditionalContrib`, so a slot's Roth part is Retirement's.
    const scaled = (part: number, kept: number) => kept + (part - kept) * scale;
    for (const slot of slots) {
      const kept = portfolioPart(slot);
      const newEmployee = roundToCents(scaled(slot.employeeContrib, kept));
      slot.rothContrib = roundToCents(slot.rothContrib * scale);
      slot.traditionalContrib = roundToCents(
        scaled(slot.traditionalContrib, kept),
      );
      slot.employeeContrib = newEmployee;
      slot.remainingSpace = remainingRoom(slot, newEmployee);
    }
    return scale;
  }
  return null;
}
