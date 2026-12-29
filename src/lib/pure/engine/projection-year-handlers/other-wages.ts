/** The jobs' federally taxable other pay in a year's wages (`PlanJob.otherWages`). */
import { roundToCents, sumBy } from "../../../utils/math";
import type { ProjectionInput } from "../types/projection-result";
import type { JobsPay } from "../types/year-pay";

/** Whether the household tracks each earner's own pay: a `salaryByPerson` naming someone. An empty
 *  map is one salary for the household. */
export function hasPerPersonSalary(
  input: Pick<ProjectionInput, "salaryByPerson">,
): boolean {
  return Object.keys(input.salaryByPerson ?? {}).length > 0;
}

/** An earner's pay today: their own (`salaryByPerson`), else the household's for
 *  `salaryPersonId`; undefined for anyone else. */
export function startingSalaryOf(
  input: Pick<
    ProjectionInput,
    "salaryByPerson" | "salaryPersonId" | "currentSalary"
  >,
  personId: number,
): number | undefined {
  if (hasPerPersonSalary(input)) return input.salaryByPerson?.[personId];
  return personId === input.salaryPersonId ? input.currentSalary : undefined;
}

/** One earner's other pay on `own`, their pay this year: their jobs' other pay as a share of the
 *  same jobs' pay, so it grows with raises and stops with the pay. */
function otherPayOn(
  { byPerson, otherByPerson }: JobsPay,
  id: number,
  own: number,
): number {
  const other = otherByPerson.get(id) ?? 0;
  if (other === 0) return 0;
  const pay = byPerson.get(id);
  if (!pay) throw new Error(`Person ${id} has other wages but no salary`);
  return roundToCents((other * own) / pay);
}

/** The other pay on `pay` (each earner's pay this year, by person id): its `total`, and each
 *  earner's pay with it (`withOther`). Wages only: never a contribution base or take-home. */
export function otherWagesOn(
  jobsPay: JobsPay,
  pay: Readonly<Record<number, number>> | undefined,
): { total: number; withOther: Record<number, number> | undefined } {
  if (!pay) return { total: 0, withOther: undefined };
  const parts = Object.entries(pay).map(
    ([id, own]) => [id, own, otherPayOn(jobsPay, Number(id), own)] as const,
  );
  return {
    total: sumBy(parts, ([, , other]) => other),
    withOther: Object.fromEntries(
      parts.map(([id, own, other]) => [id, own + other]),
    ),
  };
}
