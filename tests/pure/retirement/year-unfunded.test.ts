/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal decumulation rows without every unrelated engine field */
/**
 * A retirement year's funding facts (fictional year rows): money gone, spending still due, and
 * an unfunded year.
 */
import { describe, it, expect } from "vitest";
import {
  moneyGone,
  stillDue,
  yearUnfunded,
} from "@/lib/pure/retirement/year-unfunded";
import type { EngineDecumulationYear } from "@/lib/pure/engine/types";

/** A year with a $40,000 budget, no Social Security and no money, drawing nothing. */
const year = (r: Partial<EngineDecumulationYear>) =>
  ({
    retirementBalance: 0,
    shortfallMaterialityFloor: 50,
    afterTaxNeed: 0,
    budgetOnlyExpenses: 40000,
    ssIncome: 0,
    totalWithdrawal: 0,
    amountFromBalance: true,
    unmetNeedMaterial: false,
    ...r,
  }) as unknown as EngineDecumulationYear;

describe("year funding facts", () => {
  it("money is gone below the year's materiality floor", () => {
    expect(moneyGone(year({ retirementBalance: 49 }))).toBe(true);
    expect(moneyGone(year({ retirementBalance: 50 }))).toBe(false);
  });

  it("a balance-sized year is due its budget less Social Security, not its derived need", () => {
    expect(stillDue(year({}))).toBe(true);
    // 40,000 − 39,990 = 10 due, under its floor: the larger of $50 and 1% of 10.
    expect(stillDue(year({ ssIncome: 39_990 }))).toBe(false);
    expect(stillDue(year({ ssIncome: 45_000 }))).toBe(false);
  });

  it("a need-sized year is due its after-tax need", () => {
    expect(stillDue(year({ amountFromBalance: false }))).toBe(false);
    expect(
      stillDue(year({ amountFromBalance: false, afterTaxNeed: 30_000 })),
    ).toBe(true);
  });

  it("unfunded: money gone, spending due and nothing drawn; or a material unmet need", () => {
    expect(yearUnfunded(year({}))).toBe(true);
    expect(yearUnfunded(year({ totalWithdrawal: 5_000 }))).toBe(false);
    expect(yearUnfunded(year({ retirementBalance: 4_800 }))).toBe(false);
    expect(
      yearUnfunded(
        year({ retirementBalance: 900_000, unmetNeedMaterial: true }),
      ),
    ).toBe(true);
  });
});
