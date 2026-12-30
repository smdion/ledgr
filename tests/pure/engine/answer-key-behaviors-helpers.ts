/** The answer key's shared household readers for the decided engine
 *  behaviors (`answer-key-behaviors.test.ts` and its parts). */
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineYearProjection,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";

export const IRA = () => [acct("Traditional IRA", "ira", 1_000_000, 1)];

export function years(
  overrides: Parameters<typeof household>[1],
  accounts = IRA(),
  decumulation: Parameters<typeof household>[2] = {},
): EngineYearProjection[] {
  return calculateProjection(household(accounts, overrides, decumulation))
    .projectionByYear;
}

/** The fixture's distribution tax rates with `changes` on top. */
export function taxRates(
  changes: Partial<
    ProjectionInput["decumulationDefaults"]["distributionTaxRates"]
  >,
): Partial<ProjectionInput["decumulationDefaults"]> {
  return {
    distributionTaxRates: {
      ...household([]).decumulationDefaults.distributionTaxRates,
      ...changes,
    },
  };
}

/** Two brackets, 10% to `top` then 30%, and no standard deduction, so a
 *  year's tax reads by hand. */
export const bands = (
  top: number,
  changes: Parameters<typeof taxRates>[0] = {},
) =>
  taxRates({
    taxBrackets: [
      { threshold: 0, baseWithholding: 0, rate: 0.1 },
      { threshold: top, baseWithholding: top / 10, rate: 0.3 },
    ],
    standardDeduction: undefined,
    ...changes,
  });

/** Year `year`'s row, which must be a retirement year. */
export function retiredRow(ys: EngineYearProjection[], year: number) {
  const y = ys.find((r) => r.year === year);
  if (y?.phase !== "decumulation") throw new Error(`${year} isn't retired`);
  return y;
}

/** What a split year with no continuing Portfolio row put in: its parts' contributions and match. */
export function putIn(y: EngineYearProjection) {
  const total = (key: "contribution" | "employerMatch") =>
    y.individualAccountBalances.reduce((sum, part) => sum + part[key], 0);
  return { employee: total("contribution"), employer: total("employerMatch") };
}

/** Year `year`'s row, which must be a working year. */
export function workingRow(ys: EngineYearProjection[], year: number) {
  const y = ys.find((r) => r.year === year);
  if (y?.phase !== "accumulation") throw new Error(`${year} isn't working`);
  return y;
}

/** Ann working until 2035 (the fixture's people, a salary and no saving). */
export const WORKING = { retirementYear: 2035, currentSalary: 100_000 };
