/** Whether there is one federal return Ledgr can work out: a filing status is set, and the
 *  household is one or two adults. Taxes and the Projection both ask here; the sentences are
 *  RETURN_NOT_COVERED (plan-exclusions.ts). */
import {
  filingRules,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import type { ReturnNotCovered } from "@/lib/config/plan-exclusions";

/** From the year someone turns this age they count as an adult; anyone younger is a child, who
 *  can be listed in People without making the household one Ledgr doesn't cover. */
const ADULT_AGE = 18;

/** Why there is no return to work out in `year`; null when there is. A null status is none set;
 *  with nobody entered yet there is nothing to ask. */
export function returnNotCovered(
  status: ReturnFilingStatus | null,
  people: readonly { birthYear: number; hasPay: boolean }[],
  year: number,
): ReturnNotCovered | null {
  const adults = people.filter((p) => year - p.birthYear >= ADULT_AGE);
  if (adults.length > 2) return "threeAdults";
  if (status === null) return people.length > 0 ? "noFilingStatus" : null;
  const onePerson = filingRules(status).peopleOnReturn === 1;
  return onePerson && adults.filter((p) => p.hasPay).length > 1
    ? "twoReturns"
    : null;
}
