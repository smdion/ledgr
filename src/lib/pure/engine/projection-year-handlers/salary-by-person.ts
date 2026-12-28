/** Whose salary a working year's is: each earner's, by person id. */
import { roundToCents } from "../../../utils/math";
import type { ProjectionContext } from "./types";

/** Each earner's salary this year (`projectedSalaryByPerson`): every
 *  per-person earner's, or with the salary run for the household, all of
 *  it as `salaryPersonId`'s. Undefined when the input names no one. */
export function salaryByPersonOf(
  ctx: Pick<ProjectionContext, "input" | "hasPerPersonSalary">,
  salary: number,
  salaryByPerson: ReadonlyMap<number, number>,
): Record<number, number> | undefined {
  const wages = wagesByPersonOf(ctx, salary, salaryByPerson);
  return (
    wages &&
    Object.fromEntries(
      Array.from(wages, ([id, own]) => [id, roundToCents(own)]),
    )
  );
}

/** The same salaries, unrounded: what a year's pay limits read. */
export function wagesByPersonOf(
  ctx: {
    input: Pick<ProjectionContext["input"], "salaryPersonId">;
    hasPerPersonSalary: boolean;
  },
  salary: number,
  salaryByPerson: ReadonlyMap<number, number>,
): ReadonlyMap<number, number> | undefined {
  if (ctx.hasPerPersonSalary) return new Map(salaryByPerson);
  const id = ctx.input.salaryPersonId;
  return id === undefined ? undefined : new Map([[id, salary]]);
}
