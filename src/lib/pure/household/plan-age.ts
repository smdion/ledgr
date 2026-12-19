/**
 * A plan age as a calendar year. A verdict module (`check:layers`,
 * `headlines-come-from-readings`): whose age falls in which year is a reading's to say.
 */

/** The calendar year of a plan age, from the plan's first row. */
export function yearOfPlanAge(
  first: { year: number; age: number },
  age: number,
): number {
  return first.year + age - first.age;
}
