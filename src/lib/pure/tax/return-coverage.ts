/** Whether there is one federal return Ledgr can work out: a filing status is set, and everyone
 *  with pay is on that return. Taxes and the Projection both ask here; the sentences are
 *  RETURN_NOT_COVERED and THIRD_ADULT_LEFT_OUT (plan-exclusions.ts). */
import {
  filingRules,
  spousePair,
  type ReturnFilingStatus,
  type ReturnPerson,
} from "@/lib/config/filing-status";
import type {
  ProjectionNotCovered,
  ReturnNotCovered,
} from "@/lib/config/plan-exclusions";

/** From the year someone turns this age they count as an adult; anyone younger is a child, who
 *  can be listed in People without making the household one Ledgr doesn't cover. */
const ADULT_AGE = 18;

type CoveragePerson = Pick<ReturnPerson, "isPrimary"> & {
  birthYear: number;
  hasPay: boolean;
};

type ReturnCoverage = {
  /** Why there is no return to work out; null when there is. */
  notCovered: ReturnNotCovered | null;
  /** Why the Projection is wrong to put everyone's income on one return; null when it isn't. */
  projection: ProjectionNotCovered | null;
  /** The return is worked out, and a third adult without pay isn't on it. */
  thirdAdultLeftOut: boolean;
};

/** The household's one return in `year`. A null status is none set; with nobody entered yet there
 *  is nothing to ask. */
export function returnCoverage(
  status: ReturnFilingStatus | null,
  people: readonly CoveragePerson[],
  year: number,
): ReturnCoverage {
  const adults = people.filter((p) => year - p.birthYear >= ADULT_AGE);
  const notCovered = whyNotCovered(status, people, adults);
  const twoRetired =
    status !== null &&
    filingRules(status).peopleOnReturn === 1 &&
    adults.length > 1 &&
    !adults.some((p) => p.hasPay);
  return {
    notCovered,
    projection:
      notCovered === "noFilingStatus"
        ? null
        : (notCovered ?? (twoRetired ? "twoRetired" : null)),
    thirdAdultLeftOut: notCovered === null && adults.length > 2,
  };
}

function whyNotCovered(
  status: ReturnFilingStatus | null,
  people: readonly CoveragePerson[],
  adults: readonly CoveragePerson[],
): ReturnNotCovered | null {
  if (status === null) return people.length > 0 ? "noFilingStatus" : null;
  const paid = adults.filter((p) => p.hasPay);
  if (filingRules(status).peopleOnReturn === 1)
    return paid.length > 1 ? "twoReturns" : null;
  const couple = spousePair(status, adults, (p) => p) ?? adults;
  return paid.some((p) => !couple.includes(p)) ? "thirdAdultWithPay" : null;
}
