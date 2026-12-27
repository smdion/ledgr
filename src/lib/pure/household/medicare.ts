/** When a person's Medicare starts, and how much of a year it covers. */
import { AGE_RULES } from "@/lib/config/age-rules";
import {
  shareOfYearOwed,
  type CalendarMonth,
} from "@/lib/pure/retirement/social-security-start";

/** A person's birth year and month (1–12), as the engine holds them. */
type Person = { birthYear: number; birthMonth: number };

/** The first month a person's Medicare covers: the month they turn 65 (42 USC 426(a), 1395q(a)).
 *  A birthday on the 1st starts it a month sooner; the day isn't read. */
const medicareStartMonth = (person: Person): CalendarMonth => ({
  year: person.birthYear + AGE_RULES.medicare.age,
  month: person.birthMonth,
});

/** The share of `year`'s months a person is on Medicare. */
export const medicareShareOfYear = (person: Person, year: number): number =>
  shareOfYearOwed(medicareStartMonth(person), year);
