/** The room a contribution slot has left under its IRS limit; the slots are filled in spec-routing.ts. */
import type { AccumulationSlot } from "./types/routing";
import { roundToCents } from "../../utils/math";
import {
  getAccountTypeConfig,
  isOverflowTarget,
} from "../../config/account-types";

/** A slot's room left for employee money, after employer money that counts toward the limit (an
 *  HSA's); 0 for a brokerage, which has no limit. */
export function remainingRoom(
  slot: Pick<AccumulationSlot, "category" | "irsLimit" | "employerMatch">,
  employee: number,
): number {
  if (isOverflowTarget(slot.category)) return 0;
  const counted = getAccountTypeConfig(slot.category).matchCountsTowardLimit
    ? slot.employerMatch
    : 0;
  return roundToCents(
    Math.max(0, Math.max(0, slot.irsLimit - counted) - employee),
  );
}
