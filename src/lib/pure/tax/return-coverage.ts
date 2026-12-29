/** Whether the household fits on the one federal return Ledgr works out: one or two adults. Taxes
 *  and the Projection both ask here; the sentences are RETURN_NOT_COVERED (plan-exclusions.ts). */
import {
  filingRules,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import type { ReturnNotCovered } from "@/lib/config/plan-exclusions";

/** From the year someone turns this age they count as an adult; anyone younger is a child, who
 *  can be listed in People without making the household one Ledgr doesn't cover. */
const ADULT_AGE = 18;

/** Why the household's return isn't covered in `year`; null when it is. With no status known,
 *  only the number of adults is judged. */
export function returnNotCovered(
  status: ReturnFilingStatus | null,
  people: readonly { birthYear: number; hasPay: boolean }[],
  year: number,
): ReturnNotCovered | null {
  const adults = people.filter((p) => year - p.birthYear >= ADULT_AGE);
  if (adults.length > 2) return "threeAdults";
  const onePerson = status !== null && filingRules(status).peopleOnReturn === 1;
  return onePerson && adults.filter((p) => p.hasPay).length > 1
    ? "twoReturns"
    : null;
}
