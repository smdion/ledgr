/** Whose pay the projection grows, at what raise: what Projection Health's salary growth
 *  callout judges. */
import { type PayInput, todaysPayByYear } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { toNumberOrNull } from "@/lib/utils/numbers";

/** One person's raise on pay the projection grows; named when the household has more people. */
export type GrowingPay = { name: string | null; rate: number };

/** Each person with a current job, or a next one to start, whose pay is below the salary cap and
 *  who is paid in a year after this one, at their own typed raise. With none typed, pay follows
 *  inflation: no growth after inflation to judge, so left out. */
export function growingPay(
  input: PayInput & Pick<ProjectionInput, "salaryCap">,
  salaryByPerson: Readonly<Record<number, number>>,
  people: ReadonlyArray<{
    personId: number;
    name: string;
    salaryAnnualIncrease: string | null;
  }>,
): GrowingPay[] {
  const payIn = todaysPayByYear(input);
  // Pay stops the year before the plan retires, but for a job that ends in that year.
  const paidIn = (personId: number, year: number) =>
    !payIn(year).away.includes(personId) &&
    (year < input.withdrawalsStartYear ||
      !!input.retirementYearWorkMonths?.[personId]);
  const nextYear = input.asOfDate.getFullYear() + 1;
  const laterYears = Array.from(
    { length: Math.max(0, input.withdrawalsStartYear - nextYear + 1) },
    (_, i) => nextYear + i,
  );
  return people.flatMap(({ personId, name, salaryAnnualIncrease }) => {
    const pay = salaryByPerson[personId];
    const rate = toNumberOrNull(salaryAnnualIncrease);
    if (pay === undefined || pay <= 0 || rate === null) return [];
    if (input.salaryCap !== null && pay >= input.salaryCap) return [];
    if (!laterYears.some((year) => paidIn(personId, year))) return [];
    return [{ name: people.length > 1 ? name : null, rate }];
  });
}
