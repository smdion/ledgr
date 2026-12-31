/** The return each projected year files. The one place a year's filing status is chosen: a working
 *  year (`isWorkingYear`) files this year's, a retirement year the plan's. */
import type { ProjectionInput } from "../types/projection-result";
import type { ProjectionContext } from "./types";
import { isWorkingYear } from "./year-phase";

/** The return `year` files in place of the plan's own; none when it files the plan's. */
const workingReturnIn = (
  input: Pick<ProjectionInput, "withdrawalsStartYear" | "workingYearReturn">,
  year: number,
) => (isWorkingYear(input, year) ? input.workingYearReturn : undefined);

/** The run's context by year index: a working year's holds this year's filing status, its tax tables
 *  and its IRS limits (`workingYearReturn`), so a year's readers take all three from its input. */
export function contextByYear(
  ctx: ProjectionContext,
): (yearIndex: number) => ProjectionContext {
  const { input } = ctx;
  const { workingYearReturn, decumulationDefaults, irsLimitCaps } = input;
  if (!workingYearReturn) return () => ctx;
  const { filingStatus, taxTables } = workingYearReturn;
  const working: ProjectionContext = {
    ...ctx,
    input: {
      ...input,
      // A run with no status of its own (Simple tax mode) looks nothing up by status.
      filingStatus: input.filingStatus && filingStatus,
      irsLimitCaps: { ...irsLimitCaps, filingStatus },
      decumulationDefaults: {
        ...decumulationDefaults,
        distributionTaxRates: {
          ...decumulationDefaults.distributionTaxRates,
          ...taxTables,
        },
      },
    },
  };
  const firstYear = input.asOfDate.getFullYear();
  return (yearIndex) =>
    workingReturnIn(input, firstYear + yearIndex) ? working : ctx;
}

/** The filing status the plan's first year reads its IRS limits on, for a page beside the run. */
export const firstYearLimitsStatus = (
  input: Pick<
    ProjectionInput,
    "asOfDate" | "irsLimitCaps" | "withdrawalsStartYear" | "workingYearReturn"
  >,
): string =>
  workingReturnIn(input, input.asOfDate.getFullYear())?.filingStatus ??
  input.irsLimitCaps.filingStatus;
