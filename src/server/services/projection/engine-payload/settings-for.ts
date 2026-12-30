/**
 * One person's retirement settings in the active profile: their own
 * per-person row, the household person's row where an age is missing.
 */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import { finiteNumberOrNull, toNumber } from "@/lib/utils/numbers";
import { zDecimal } from "@/lib/utils/zod-fields";
import { socialSecurityMark } from "@/lib/config/display-labels/retirement-projection";
import {
  fraBirthYear,
  fullRetirementStartAge,
} from "@/lib/config/social-security";
import {
  planPeople,
  type PlanHousehold,
} from "@/lib/pure/household/plan-people";
import { getPrimaryPerson } from "@/lib/pure/household/primary-person";
import { computeAdjustedBenefit } from "@/lib/pure/retirement/social-security";
import type * as schema from "@/lib/db/schema";
import { calendarMonth, calendarYear } from "@/lib/utils/date";
import type { RetirementData } from "./load";

type ProfilePersonRow = typeof schema.retirementProfilePeople.$inferSelect;

/** The active profile's rows, and what a person with no row reads. */
export type ActiveProfileRows = {
  /** The active profile's `retirement_profile_people` rows. */
  profilePeople: ProfilePersonRow[];
  /** The household person's row: the household settings row's person (pickProfileSettingsRow). */
  household: ProfilePersonRow;
};

/** The active profile's rows for settingsFor; null when the household person has no row. */
export function activeProfileRows(
  profilePeople: ProfilePersonRow[],
  householdPersonId: number,
): ActiveProfileRows | null {
  const household = profilePeople.find((r) => r.personId === householdPersonId);
  return household ? { profilePeople, household } : null;
}

/**
 * A person's settings, each looked up once: their per-person row's field
 * (every person in a profile has one). An age they have no row for is the
 * household person's. Social Security and the raise rate are only their own.
 */
export function settingsFor(personId: number, profile: ActiveProfileRows) {
  const { household } = profile;
  const pp = profile.profilePeople.find((r) => r.personId === personId);
  const pia = pp?.socialSecurityPia ?? null;
  return {
    retirementAge: pp?.retirementAge ?? household.retirementAge,
    endAge: pp?.endAge ?? household.endAge,
    // Only the per-person row holds it: null or no number is "follow inflation",
    // never another person's rate. An explicit 0 is a real rate (a freeze).
    salaryAnnualIncrease: finiteNumberOrNull(pp?.salaryAnnualIncrease),
    // Only the per-person row holds it: null, or text a save would refuse, is
    // missing (no benefit, warned), so the engine and the screens read one number.
    socialSecurityPia: zDecimal.safeParse(pia).success ? pia : null,
    // null: the person's full retirement age (perPersonSettingsFor).
    ssStartAge: pp?.ssStartAge ?? household.ssStartAge,
    // Only the per-person row holds it; null there is "not overridden".
    ruleOf55Override: pp?.ruleOf55Override ?? true,
  };
}

/** The household person's settings: the household row's person, read from
 *  their per-person row like anyone else's. */
export const householdPersonValues = (profile: ActiveProfileRows) =>
  settingsFor(profile.household.personId, profile);

/**
 * The retirement settings of each person the plan is for (`planPeople`) in the
 * active profile (per-person age display and editing), with the what-if
 * retirement age applied, and the mark naming whose Social Security isn't
 * entered as a note. `enginePeople` is everyone: an account's owner can be a
 * child, or a parent the plan isn't for.
 */
export function perPersonSettingsFor(
  people: RetirementData["people"],
  activeProfileRows: ActiveProfileRows,
  plan: PlanHousehold & { retirementAgeDelta?: number | undefined },
) {
  const primaryId = getPrimaryPerson(people)?.id;
  const perPersonSettings = planPeople(people, plan).map((p) => {
    const own = settingsFor(p.id, activeProfileRows);
    const ssStartAge = own.ssStartAge ?? fullRetirementStartAge(p.dateOfBirth);
    return {
      personId: p.id,
      name: p.name,
      isPrimary: p.id === primaryId,
      birthYear: calendarYear(p.dateOfBirth),
      dateOfBirth: p.dateOfBirth,
      retirementAge: own.retirementAge + (plan.retirementAgeDelta ?? 0),
      endAge: own.endAge,
      // The raise rate as typed: the per-person control edits it directly.
      // Null = none typed: pay follows inflation. A save never turns it into 0.
      salaryAnnualIncrease:
        own.salaryAnnualIncrease == null
          ? null
          : String(own.salaryAnnualIncrease),
      socialSecurityPia: own.socialSecurityPia,
      ssStartAge,
      // What their own amount pays a month from that age, for the page to show beside it.
      socialSecurityMonthlyAtStart:
        own.socialSecurityPia == null
          ? null
          : computeAdjustedBenefit(
              toNumber(own.socialSecurityPia),
              fraBirthYear(p.dateOfBirth),
              ssStartAge * MONTHS_PER_YEAR,
            ),
      ruleOf55Override: own.ruleOf55Override,
    };
  });

  // The engine's list of the household's people, one person included.
  const enginePeople = people.map((p) => ({
    personId: p.id,
    birthYear: calendarYear(p.dateOfBirth),
    birthMonth: calendarMonth(p.dateOfBirth),
    medicarePartD: p.medicarePartD,
    medicareStart: p.medicareStart,
  }));
  // A per-person row's person is always among the people (it goes with them).
  const householdId = activeProfileRows.household.personId;
  const own = householdPersonValues(activeProfileRows);
  const householdPerson = {
    ...own,
    ssStartAge:
      own.ssStartAge ??
      fullRetirementStartAge(
        people.find((p) => p.id === householdId)!.dateOfBirth,
      ),
  };
  const mark = socialSecurityMark(perPersonSettings);
  const notes = mark === null ? [] : [mark];
  return { perPersonSettings, enginePeople, notes, householdPerson };
}
