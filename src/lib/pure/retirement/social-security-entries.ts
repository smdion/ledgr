/**
 * What each person's Social Security pays, from `perPersonSettings`: the one place for the claiming
 * age, the MFJ spousal benefit and "worker has filed", rebuilt per sweep age for the whole
 * household. The engine reads these as `socialSecurityEntries` with two or more people, and one
 * person's as `socialSecurityAnnual`.
 */
import {
  computeAdjustedBenefit,
  computeSpousalBenefit,
} from "@/lib/pure/retirement/social-security";
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { fraBirthYear } from "@/lib/config/social-security";
import {
  parseReturnFilingStatus,
  spousePair,
} from "@/lib/config/filing-status";
import { toNumber } from "@/lib/utils/numbers";
import { calendarMonth } from "@/lib/utils/date";
import {
  socialSecurityStartMonth,
  type CalendarMonth,
} from "@/lib/pure/retirement/social-security-start";
import {
  SS_EARLIEST_CLAIMING_AGE_MONTHS,
  SS_LATEST_CLAIMING_AGE_MONTHS,
} from "@/lib/config/social-security";

const MIN_CLAIMING_AGE = SS_EARLIEST_CLAIMING_AGE_MONTHS / 12; // 62
const MAX_CLAIMING_AGE = SS_LATEST_CLAIMING_AGE_MONTHS / 12; // 70

export type SsPerson = {
  personId: number;
  name: string;
  birthYear: number;
  /** Stored `YYYY-MM-DD`: the FRA table reads `fraBirthYear(dateOfBirth)` (a January 1 birth
   *  is the prior year's), the claim year reads `birthYear`. */
  dateOfBirth: string;
  /** The monthly benefit at FRA. Null = none stored: no benefit of their own (the payload warns
   *  and names the person). */
  socialSecurityPia: string | null;
  ssStartAge: number;
  /** The spouse stored on their row (`people.spouse_person_id`); absent or null = none. */
  spousePersonId?: number | null;
};

type SsEntry = {
  personId: number;
  personName: string;
  annualAmount: number;
  startAge: number;
  birthYear: number;
  /** From the worker's claim month, own plus the spousal excess (the engine's entry field). */
  fromSpouseFiling?: CalendarMonth & { annualAmount: number };
  /** The stored spouse, passed on for the engine's RMD pair (only when stored). */
  spousePersonId?: number;
};

/** The month a person's benefit claimed at `claimAge` starts. */
const startMonth = (p: SsPerson, claimAge: number) =>
  socialSecurityStartMonth(p.birthYear, calendarMonth(p.dateOfBirth), claimAge);

/** Per-person what-if override keyed by `personId` (claiming-age sweep). Each field is optional;
 *  an unset one keeps the person's stored value. */
export type SsEntryOverride = {
  pia?: number;
  startAge?: number;
};

/**
 * @param filingStatus    spouses only on a joint return: the stored pair, else exactly two people
 * @param ssStartAgeDelta whole years added to each stored claiming age, clamped to [62, 70];
 *                        ignored for a person with a `startAge` override
 */
export function buildSocialSecurityEntries(
  people: ReadonlyArray<SsPerson>,
  filingStatus: string | null | undefined,
  ssStartAgeDelta = 0,
  overridesByPerson?: ReadonlyMap<number, SsEntryOverride>,
): SsEntry[] {
  const shiftedStartAge = (p: SsPerson) => {
    const overrideStartAge = overridesByPerson?.get(p.personId)?.startAge;
    if (overrideStartAge !== undefined) {
      return Math.min(
        Math.max(overrideStartAge, MIN_CLAIMING_AGE),
        MAX_CLAIMING_AGE,
      );
    }
    return Math.min(
      Math.max(p.ssStartAge + ssStartAgeDelta, MIN_CLAIMING_AGE),
      MAX_CLAIMING_AGE,
    );
  };
  // A year's PIA (stored a month); none stored pays nothing of their own.
  const annualPia = (p: SsPerson) =>
    overridesByPerson?.get(p.personId)?.pia ??
    toNumber(p.socialSecurityPia) * MONTHS_PER_YEAR;

  const status = parseReturnFilingStatus(filingStatus);
  const spouses = spousePair(status, people, (p) => ({
    id: p.personId,
    spouseId: p.spousePersonId,
  }));

  return people.map((ps) => {
    const startAge = shiftedStartAge(ps);
    const ownPia = annualPia(ps);
    const cohort = fraBirthYear(ps.dateOfBirth);

    // This person's own benefit, adjusted for their claiming age.
    let annualAmount = computeAdjustedBenefit(ownPia, cohort, startAge * 12);

    // Spousal benefit (the joint return's pair, `spousePair`), on the other person's PIA.
    // The excess starts the month the worker files (402(b)(1); deemed filing, 402(r)), reduced
    // for this person's age that year (402(q)). Symmetric: the higher earner's excess is $0.
    let fromSpouseFiling: SsEntry["fromSpouseFiling"];
    if (spouses) {
      const other = spouses[0] === ps ? spouses[1] : spouses[0];
      const workerStart = startMonth(other, shiftedStartAge(other));
      const ownStart = startMonth(ps, startAge);
      const excessStartsLater =
        workerStart.year * 12 + workerStart.month >
        ownStart.year * 12 + ownStart.month;
      const withExcess = computeSpousalBenefit(
        ownPia,
        annualPia(other),
        cohort,
        startAge * 12,
        excessStartsLater
          ? (workerStart.year - ps.birthYear) * 12
          : startAge * 12,
      );
      if (!excessStartsLater) annualAmount = withExcess;
      else if (withExcess > annualAmount)
        fromSpouseFiling = { ...workerStart, annualAmount: withExcess };
    }

    return {
      personId: ps.personId,
      personName: ps.name,
      annualAmount,
      startAge,
      birthYear: ps.birthYear,
      ...(fromSpouseFiling ? { fromSpouseFiling } : {}),
      ...(ps.spousePersonId != null
        ? { spousePersonId: ps.spousePersonId }
        : {}),
    };
  });
}
