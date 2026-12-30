// A person's age for a rule, and how many in the household meet one; the
// rules live in lib/config/age-rules.ts.
import { AGE_RULES, type AgeRuleKey } from "@/lib/config/age-rules";
import {
  ageInYear,
  calendarYear,
  getAge,
  parseLocalDateOnly,
} from "@/lib/utils/date";
import { safeDivide } from "@/lib/utils/math";

/** A person's birth year and month (1–12), as `people` holds them; the day
 *  isn't read. */
export type Birth = { year: number; month: number };

/** Whether someone born in `birthYear` meets `rule` by Dec 31 of `year`. */
export function reachesAgeRule(
  birthYear: number,
  rule: AgeRuleKey,
  year: number,
): boolean {
  return ageInYear(birthYear, year) >= AGE_RULES[rule].age;
}

/** Whether someone born in `birthYear` counts as an adult in `year`: from the year they turn 18.
 *  Anyone younger is a child, who can be listed in People but has no return or plan of their own. */
export const isAdult = (birthYear: number, year: number) =>
  ageInYear(birthYear, year) >= 18;

/**
 * How many people meet `rule` in `year`. Without per-person birth years,
 * the household's one representative age (already the age in `year`)
 * stands for one person.
 */
export function countReachingAgeRule(
  perPersonBirthYears: readonly number[] | undefined,
  representativeAge: number,
  rule: AgeRuleKey,
  year: number,
): number {
  if (perPersonBirthYears && perPersonBirthYears.length > 0) {
    return perPersonBirthYears.filter((by) => reachesAgeRule(by, rule, year))
      .length;
  }
  return representativeAge >= AGE_RULES[rule].age ? 1 : 0;
}

/** The age in `year` (at Dec 31) of a stored `YYYY-MM-DD` date of birth. */
export function ageInYearOf(dateOfBirth: string, year: number): number {
  return ageInYear(calendarYear(dateOfBirth), year);
}

/** The household's average age in `year`, over the people its plan is for (`planPeople`), so a
 *  listed child isn't in it: each one's year minus birth year, averaged; 0 with no people. */
export function householdAverageAge(
  people: { dateOfBirth: string }[],
  year: number,
): number {
  const ageSum = people.reduce(
    (s, p) => s + (year - calendarYear(p.dateOfBirth)),
    0,
  );
  return safeDivide(ageSum, people.length, 0);
}

/** Age on `asOf` of a stored `YYYY-MM-DD` birth date, read as local
 *  midnight like `asOf`'s own calendar day. */
export function ageOnDate(dateOfBirth: string, asOf: Date): number {
  return getAge(parseLocalDateOnly(dateOfBirth), asOf);
}
