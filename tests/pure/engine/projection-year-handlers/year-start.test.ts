/**
 * creditWorkMonths: what a split retirement year's work months save, on the
 * engine's own context and state for one invented household: Ann retires in
 * 2027 after six work months, holds a $100,000 IRA, and saves $12,000 a year
 * into a brokerage held as Portfolio money. 0% return.
 */
import { describe, expect, it } from "vitest";
import { validateEngineInputs } from "@/lib/pure/engine/input-validation";
import { resolveLumpSums } from "@/lib/pure/engine/lump-sum-targets";
import { buildProjectionContext } from "@/lib/pure/engine/projection-year-handlers/context";
import { buildProjectionState } from "@/lib/pure/engine/projection-year-handlers/state";
import { runPreYearSetup } from "@/lib/pure/engine/projection-year-handlers/pre-year-setup";
import { creditWorkMonths } from "@/lib/pure/engine/projection-year-handlers/year-start";
import { makeContributionSpec, paysInto } from "../../fixtures/engine-fixtures";
import { withAccountId } from "../../fixtures/engine-input";
import { acct, household } from "../../fixtures/two-person-household";

/** 2027's start, its work months credited, from the opening balances. */
function start2027(workMonths: number) {
  const brokerage = withAccountId({
    ...acct("Ann brokerage", "brokerage", 0, 1, "afterTax"),
    parentCategory: "Portfolio",
  });
  const input = household([acct("Ann IRA", "ira", 100_000, 1), brokerage], {
    currentSalary: 100_000,
    withdrawalsStartYear: 2027,
    retirementYearWorkMonths: { 1: workMonths },
    contributionSpecs: [
      makeContributionSpec({
        category: "brokerage",
        name: "Ann brokerage",
        method: "fixed_annual",
        value: 12_000,
        baseAnnual: 12_000,
        taxTreatment: "after_tax",
        personId: 1,
        parentCategory: "Portfolio",
        contributionAccountId: 1,
        account: paysInto(brokerage),
      }),
    ],
  });
  const lumpSums = resolveLumpSums(input);
  const ctx = {
    ...buildProjectionContext(input, validateEngineInputs(input, [])),
    lumpSumTargets: lumpSums.targets,
    lumpSumsByYear: lumpSums.byYear,
  };
  const state = buildProjectionState(input, ctx);
  const setup = runPreYearSetup(ctx, state, 1);
  if (setup.isAccumulation) throw new Error("2027 is a retirement year");
  return { setup, started: creditWorkMonths(ctx, state, setup) };
}

describe("creditWorkMonths", () => {
  // 12,000 × 6/12 = 6,000, all of it Portfolio money: in the total, never in
  // what retirement spending may draw.
  it("six work months put 6,000 into the Portfolio brokerage, outside the retirement balance", () => {
    const { setup } = start2027(6).started;
    expect(setup.nonRetirement.total.brokerage).toBe(6_000);
    expect(setup.totalBalance).toBe(106_000);
    expect(setup.retirementBalance).toBe(100_000);
  });

  it("with no work months it credits nothing and leaves the year's setup as it is", () => {
    const { setup, started } = start2027(0);
    expect(started).toEqual({ setup, saving: { slots: [] } });
  });
});
