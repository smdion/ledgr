/** Whose pay the projection grows, at what raise: what Projection Health's salary growth
 *  callout judges. */
import { workingYearsOf } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { toNumberOrNull } from "@/lib/utils/numbers";

/** One person's raise on pay the projection grows; named when the household has more people. */
export type GrowingPay = { name: string | null; rate: number };

/** Each person with a current job, or a next one to start, whose pay is below the salary cap and
 *  who is paid in a year after this one, at their own stored raise (with none, left out). */
export function growingPay(
  input: Parameters<typeof workingYearsOf>[0] &
    Pick<ProjectionInput, "asOfDate" | "salaryCap">,
  salaryByPerson: Readonly<Record<number, number>>,
  people: ReadonlyArray<{
    personId: number;
    name: string;
    salaryAnnualIncrease: string | null;
  }>,
): GrowingPay[] {
  const working = workingYearsOf(input);
  return people.flatMap(({ personId, name, salaryAnnualIncrease }) => {
    const pay = salaryByPerson[personId];
    const rate = toNumberOrNull(salaryAnnualIncrease);
    if (pay === undefined || pay <= 0 || rate === null) return [];
    if (input.salaryCap !== null && pay >= input.salaryCap) return [];
    // Pay stops the year before the plan retires, but for a job that ends in that year.
    const { start, end } = working[personId] ?? { start: null, end: null };
    const lastPaidYear =
      end !== null && end <= input.retirementYear
        ? end
        : input.retirementYear - 1;
    if (lastPaidYear <= input.asOfDate.getFullYear()) return [];
    if (start !== null && start > lastPaidYear) return [];
    return [{ name: people.length > 1 ? name : null, rate }];
  });
}
