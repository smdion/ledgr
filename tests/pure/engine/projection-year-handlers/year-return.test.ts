/**
 * Which filing status each projected year files: this year's to the year before the retirement
 * year, the plan's from it on. The tax it makes is the answer key's (engine/D29-status-*).
 */
import { describe, expect, it } from "vitest";
import { validateEngineInputs } from "@/lib/pure/engine/input-validation";
import { resolveLumpSums } from "@/lib/pure/engine/lump-sum-targets";
import { buildProjectionContext } from "@/lib/pure/engine/projection-year-handlers/context";
import {
  contextByYear,
  firstYearLimitsStatus,
} from "@/lib/pure/engine/projection-year-handlers/year-return";
import type { ProjectionInput } from "@/lib/pure/engine/types/projection-result";
import { household } from "../../fixtures/two-person-household";
import { IRA } from "../answer-key-behaviors-helpers";

const FIRST_YEAR = household(IRA()).asOfDate.getFullYear();

/** A couple on the plan's joint return, retiring `workingYears` after the plan's first year, who
 *  file Head of Household until then. */
function planRetiring(workingYears: number): ProjectionInput {
  const input = household(IRA(), {
    withdrawalsStartYear: FIRST_YEAR + workingYears,
    filingStatus: "MFJ",
  });
  const joint = {
    ...input,
    irsLimitCaps: { ...input.irsLimitCaps, filingStatus: "MFJ" },
  };
  const { distributionTaxRates } = input.decumulationDefaults;
  return {
    ...joint,
    workingYearReturn: { filingStatus: "HOH", taxTables: distributionTaxRates },
  };
}

function contextsOf(input: ProjectionInput) {
  const { targets, byYear } = resolveLumpSums(input);
  const ctx = {
    ...buildProjectionContext(input, validateEngineInputs(input, [])),
    lumpSumTargets: targets,
    lumpSumsByYear: byYear,
  };
  return { ctx, contextOf: contextByYear(ctx) };
}

describe("the return each projected year files", () => {
  it("is this year's to the year before the retirement year, then the plan's", () => {
    const { ctx, contextOf } = contextsOf(planRetiring(2));
    const statuses = [0, 1, 2, 3].map((y) => {
      const { filingStatus, irsLimitCaps } = contextOf(y).input;
      return [filingStatus, irsLimitCaps.filingStatus];
    });
    expect(statuses).toEqual([
      ["HOH", "HOH"],
      ["HOH", "HOH"],
      ["MFJ", "MFJ"],
      ["MFJ", "MFJ"],
    ]);
    expect(contextOf(2)).toBe(ctx);
  });

  it("is the plan's in every year once the household has retired", () => {
    const input = planRetiring(0);
    const { ctx, contextOf } = contextsOf(input);
    expect(contextOf(0)).toBe(ctx);
    expect(firstYearLimitsStatus(input)).toBe("MFJ");
  });

  it("the first year's IRS limits are read on the return it files", () => {
    const input = planRetiring(2);
    expect(firstYearLimitsStatus(input)).toBe("HOH");
    expect(
      firstYearLimitsStatus({ ...input, workingYearReturn: undefined }),
    ).toBe("MFJ");
  });
});
