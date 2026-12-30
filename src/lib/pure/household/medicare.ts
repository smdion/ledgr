/** When a person's Medicare starts, and how much of a year it covers. */
import { MEDICARE_AGE } from "@/lib/config/age-rules";
import {
  shareOfYearOwed,
  type CalendarMonth,
} from "@/lib/pure/retirement/social-security-start";

/** A person's birth year and month (1–12), as the engine holds them, and the month entered for
 *  their Medicare ("YYYY-MM"; null or absent: none is). */
type Person = {
  birthYear: number;
  birthMonth: number;
  medicareStart?: string | null;
};

/** The first month a person's Medicare covers: the one entered (someone who works past 65 can sign
 *  up later), else the month they turn 65 (42 USC 426(a), 1395q(a)). A birthday on the 1st starts it
 *  a month sooner; the day isn't read. */
export const medicareStartMonth = ({
  birthYear,
  birthMonth,
  medicareStart,
}: Person): CalendarMonth =>
  medicareStart
    ? {
        year: Number(medicareStart.slice(0, 4)),
        month: Number(medicareStart.slice(5)),
      }
    : { year: birthYear + MEDICARE_AGE, month: birthMonth };

/** The share of `year`'s months a person is on Medicare. */
export const medicareShareOfYear = (person: Person, year: number): number =>
  shareOfYearOwed(medicareStartMonth(person), year);
