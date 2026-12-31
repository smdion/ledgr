/**
 * A working year says when no retirement contribution is entered. A year that
 * saves $0 of what is entered (a limit reached, saving cut) doesn't say so.
 */
import { describe, expect, it } from "vitest";
import { engineHousehold } from "../../fixtures/answer-key-household";
import { savingToBrokerage } from "../fixtures/saving-specs";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  ContributionSpec,
  ProjectionInput,
} from "@/lib/pure/engine/types";

const worker = (): ProjectionInput =>
  engineHousehold({
    status: "Single",
    people: [{ birthYear: 1986, job: { salary: 120_000, lastYear: 2050 } }],
    brokerage: { balance: 50_000, basis: 50_000 },
    spending: 60_000,
    endYear: 2055,
  });

/** 10% of pay entered, each contribution changed by `change`. */
function saver(change: Partial<ContributionSpec> = {}): ProjectionInput {
  const input = savingToBrokerage(worker(), 0.1);
  return {
    ...input,
    contributionSpecs: input.contributionSpecs!.map((spec) => ({
      ...spec,
      ...change,
    })),
  };
}

/** What 2026 saves, and whether it says nothing is entered. */
function firstYear(input: ProjectionInput) {
  const row = calculateProjection(input).projectionByYear[0]!;
  if (row.phase !== "accumulation") throw new Error("2026 isn't working");
  return [row.totalEmployee, row.noRetirementContribution];
}

describe("noRetirementContribution", () => {
  it("is set with nothing entered, or $0 entered", () => {
    expect(firstYear(worker())).toEqual([0, true]);
    expect(firstYear(saver({ value: 0, baseAnnual: 0 }))).toEqual([0, true]);
  });

  it("is set when only Portfolio saving is entered", () => {
    expect(firstYear(saver({ parentCategory: "Portfolio" }))).toEqual([
      12_000,
      true,
    ]);
  });

  it("is absent when a contribution is entered, whatever is saved of it", () => {
    expect(firstYear(saver())).toEqual([12_000, undefined]);
    // The year's money is already in: none is left to save.
    expect(
      firstYear(saver({ partYear: { 2026: { share: 1, left: 0 } } })),
    ).toEqual([0, undefined]);
    // Its limit holds this year's money to $0; `configured` keeps what was entered.
    const [, saysNothing] = firstYear(
      saver({
        value: 0,
        baseAnnual: 0,
        configured: { value: 0.1, baseAnnual: 12_000 },
      }),
    );
    expect(saysNothing).toBeUndefined();
    // Auto Maximize with $0 typed fills its room from next year.
    const [, maximized] = firstYear(
      saver({ value: 0, baseAnnual: 0, maximize: { weight: 0, part: 1 } }),
    );
    expect(maximized).toBeUndefined();
  });
});
