/** What a year is closed with: its gross income, and the snapshot its tax split is read from. */
import { calendarYear } from "@/lib/utils/date";
import { sumBy } from "@/lib/utils/math";
import {
  type PersonYearIncome,
  yearIncomeTotal,
} from "@/lib/pure/household/year-income";

/** The gross income a year closes with unless someone types another: the total of `yearGrossIncome`'s
 *  people, or null (not known) while anyone who worked that year has no pay for it, or none for one
 *  of their jobs, or nobody has any. `known` and `missing` name who is in it and who isn't. */
export function closingIncome<P extends { id: number; name: string }>(
  perPerson: readonly { person: P; income: PersonYearIncome | null }[],
  worked: (person: P) => boolean,
) {
  const whole = (income: PersonYearIncome | null) =>
    income?.recorded && !income.missingPay ? income : null;
  const known = perPerson.flatMap(({ person, income }) => {
    const pay = whole(income);
    return pay ? [{ name: person.name, amount: yearIncomeTotal(pay) }] : [];
  });
  const missing = perPerson
    .filter(({ person, income }) => !whole(income) && worked(person))
    .map(({ person }) => person.name);
  const estimate =
    known.length > 0 && missing.length === 0
      ? sumBy(known, (pay) => pay.amount)
      : null;
  return { estimate, known, missing };
}

/** The snapshot nearest `date`, or none. */
export function nearestSnapshot<T extends { snapshotDate: string }>(
  date: string,
  candidates: readonly (T | undefined)[],
): T | undefined {
  const daysFrom = (day: string) =>
    Math.abs(Date.parse(day) - Date.parse(date));
  return candidates
    .filter((x) => x !== undefined)
    .sort((a, b) => daysFrom(a.snapshotDate) - daysFrom(b.snapshotDate))[0];
}

/** The snapshot a closed year's tax split is read from: the year's own last one, else of the two
 *  bracketing Dec 31 the nearer. */
export function yearEndSnapshot<T extends { snapshotDate: string }>(
  yearEndDate: string,
  onOrBefore: T | undefined,
  onOrAfter: T | undefined,
): T | undefined {
  const ownYear =
    onOrBefore &&
    calendarYear(onOrBefore.snapshotDate) === calendarYear(yearEndDate);
  return ownYear
    ? onOrBefore
    : nearestSnapshot(yearEndDate, [onOrBefore, onOrAfter]);
}
