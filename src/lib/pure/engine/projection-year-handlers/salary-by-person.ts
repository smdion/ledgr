/** A year's salaries, by person id. */
import { roundToCents } from "../../../utils/math";

/** Each earner's salary in a year in whole cents (`projectedSalaryByPerson`). */
export const salaryByPersonOf = (
  salaryByPerson: ReadonlyMap<number, number>,
): Record<number, number> =>
  Object.fromEntries(
    Array.from(salaryByPerson, ([id, own]) => [id, roundToCents(own)]),
  );

/** Whether a year's match and work months go person by person. A sole earner's pay is the whole
 *  household's, so theirs are worked out on it whole, whoever's row the money is on. */
export const hasSeveralEarners = (
  salaryByPerson: ReadonlyMap<number, number>,
): boolean => salaryByPerson.size > 1;
