/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal year fixtures without every unrelated field of the full engine types */
/** A projection year narrowed to one parent category (lib/pure/retirement/parent-category-filter). */
import { describe, it, expect } from "vitest";
import {
  isAccumYear,
  filterYearByParentCategory,
} from "@/lib/pure/retirement/parent-category-filter";
import { rowTotal } from "@/lib/pure/retirement/row-total";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";
import { accountBalancesFromTaxBuckets } from "../fixtures/tax-bucket-split";
import { sliceTotalsOfRows, withSliceTotals } from "../../fixtures/year-slices";

describe("isAccumYear", () => {
  it("returns true for accumulation-phase years", () => {
    expect(isAccumYear({ phase: "accumulation" } as EngineYearProjection)).toBe(
      true,
    );
  });

  it("returns false for decumulation-phase years", () => {
    expect(isAccumYear({ phase: "decumulation" } as EngineYearProjection)).toBe(
      false,
    );
  });
});

describe("filterYearByParentCategory", () => {
  function makeYear(): EngineYearProjection {
    return withSliceTotals({
      year: 2026,
      age: 40,
      phase: "accumulation",
      individualAccountBalances: [
        {
          name: "401k A",
          category: "401k",
          taxType: "preTax",
          parentCategory: "Retirement",
          balance: 10000,
          contribution: 0,
          employerMatch: 0,
          growth: 0,
          ownerPersonId: 1,
          ownerName: "Alice",
        },
        {
          name: "Brokerage A",
          category: "brokerage",
          taxType: "afterTax",
          parentCategory: "Portfolio",
          balance: 5000,
          contribution: 0,
          employerMatch: 0,
          growth: 0,
          ownerPersonId: 1,
          ownerName: "Alice",
        },
      ],
      balanceByTaxType: {
        preTax: 10000,
        taxFree: 0,
        hsa: 0,
        afterTax: 5000,
        afterTaxBasis: 3000,
      },
      balanceByAccount: accountBalancesFromTaxBuckets({
        preTax: 10000,
        taxFree: 0,
        hsa: 0,
        afterTax: 5000,
        afterTaxBasis: 3000,
      }),
      allAccountsBalance: 15000,
      slots: [],
    } as unknown as EngineYearProjection);
  }

  it("filters individualAccountBalances to only the matching parentCategory", () => {
    const result = filterYearByParentCategory(makeYear(), "Retirement");
    expect(result.individualAccountBalances).toHaveLength(1);
    expect(result.individualAccountBalances[0]!.category).toBe("401k");
  });

  it("counts an account with no stored parent as Retirement money", () => {
    const yr = makeYear();
    yr.individualAccountBalances[0]!.parentCategory = "";
    const result = filterYearByParentCategory(yr, "Retirement");
    expect(result.individualAccountBalances.map((a) => a.category)).toEqual([
      "401k",
    ]);
  });

  it("recomputes balanceByTaxType from the filtered accounts", () => {
    const result = filterYearByParentCategory(makeYear(), "Retirement");
    expect(result.balanceByTaxType.preTax).toBe(10000);
    expect(result.balanceByTaxType.afterTax).toBe(0);
  });

  it("the row total is the view's; the engine's two balances are left alone", () => {
    const yr = makeYear();
    const result = filterYearByParentCategory(yr, "Retirement");
    expect(rowTotal(result)).toBe(10000);
    expect(result.allAccountsBalance).toBe(yr.allAccountsBalance);
    expect(result.retirementBalance).toBe(yr.retirementBalance);
  });

  it("rescopes an accumulation year's contributions to the filtered accounts", () => {
    // $8k into the Retirement 401k (+$2k match) and $6k into a Portfolio
    // brokerage the engine routed through the same household slots.
    const yr = makeYear() as unknown as Record<string, unknown> & {
      individualAccountBalances: {
        contribution: number;
        employerMatch: number;
      }[];
    };
    yr.individualAccountBalances[0]!.contribution = 8000;
    yr.individualAccountBalances[0]!.employerMatch = 2000;
    yr.individualAccountBalances[1]!.contribution = 6000;
    Object.assign(yr, {
      sliceTotals: sliceTotalsOfRows(
        yr.individualAccountBalances as unknown as IndividualAccountYearBalance[],
      ),
      totalEmployee: 14000,
      totalEmployer: 2000,
      totalRoth: 0,
      totalTraditional: 8000,
      slots: [
        {
          category: "401k",
          employeeContrib: 8000,
          employerMatch: 2000,
          rothContrib: 0,
          traditionalContrib: 8000,
        },
        {
          category: "brokerage",
          employeeContrib: 6000,
          employerMatch: 0,
          rothContrib: 0,
          traditionalContrib: 0,
        },
      ],
    });
    const result = filterYearByParentCategory(
      yr as unknown as EngineYearProjection,
      "Retirement",
    ) as unknown as {
      totalEmployee: number;
      totalEmployer: number;
      totalTraditional: number;
      slots: { category: string; employeeContrib: number }[];
    };
    expect(result.totalEmployee).toBe(8000);
    expect(result.totalEmployer).toBe(2000);
    expect(result.totalTraditional).toBe(8000);
    expect(
      result.slots.find((s) => s.category === "brokerage")!.employeeContrib,
    ).toBe(0);
    expect(
      result.slots.find((s) => s.category === "401k")!.employeeContrib,
    ).toBe(8000);
  });

  it("does not mutate the original year object", () => {
    const original = makeYear();
    const originalLen = original.individualAccountBalances.length;
    filterYearByParentCategory(original, "Retirement");
    expect(original.individualAccountBalances).toHaveLength(originalLen);
  });

  it("narrows a year with no account rows by its slices (no accounts entered, or Simple tax mode)", () => {
    // The rows are empty, but the engine still states the money by slice:
    // the Retirement view keeps the Retirement 401k, not the Portfolio
    // brokerage, and its row total is that view's.
    const yr = { ...makeYear(), individualAccountBalances: [] };
    const result = filterYearByParentCategory(yr, "Retirement");
    expect(result.individualAccountBalances).toEqual([]);
    expect(result.balanceByTaxType.preTax).toBe(10000);
    expect(result.balanceByTaxType.afterTax).toBe(0);
    expect(rowTotal(result)).toBe(10000);
    expect(result.allAccountsBalance).toBe(15000);
    expect(result.sliceTotals.map((s) => s.parentCategory)).toEqual([
      "Retirement",
    ]);
  });

  it("counts a slot's own money: the brokerage ramp is credited beside the slot, not in it", () => {
    // A Portfolio brokerage receives $5,000 from its slot and the $1,000
    // ramp; the part's contribution carries both, rampContribution the ramp.
    const brokerage: IndividualAccountYearBalance = {
      accountKey: "acct:9" as IndividualAccountYearBalance["accountKey"],
      name: "Portfolio Brokerage",
      category: "brokerage",
      taxType: "afterTax",
      parentCategory: "Portfolio",
      balance: 6000,
      costBasis: 6000,
      contribution: 6000,
      employerMatch: 0,
      growth: 0,
      intentionalContribution: 5000,
      overflowContribution: 0,
      rampContribution: 1000,
    };
    const yr = withSliceTotals({
      ...makeYear(),
      individualAccountBalances: [brokerage],
      slots: [
        {
          category: "brokerage",
          employeeContrib: 5000,
          employerMatch: 0,
          rothContrib: 0,
          traditionalContrib: 5000,
        },
      ],
      totalEmployee: 5000,
    } as unknown as EngineYearProjection);
    const result = filterYearByParentCategory(yr, "Portfolio");
    if (result.phase !== "accumulation")
      throw new Error("expected accumulation");
    expect(result.slots[0]!.employeeContrib).toBe(5000);
    expect(result.totalEmployee).toBe(5000);
    expect(result.slots[0]!.traditionalContrib).toBe(0);
  });

  // A retirement year where most of a category's withdrawal came from a
  // Portfolio-parented account: the Retirement view's slots and totals hold
  // only its own accounts' draws, so its balance and withdrawal are one pool.
  function makeDecumYear(): EngineYearProjection {
    return withSliceTotals({
      year: 2077,
      age: 88,
      phase: "decumulation",
      individualAccountBalances: [
        {
          name: "Retirement Brokerage (Bluepeak)",
          category: "brokerage",
          taxType: "afterTax",
          parentCategory: "Retirement",
          balance: 140000,
          draw: { withdrawal: 14000 },
          contribution: 0,
          employerMatch: 0,
          growth: 7000,
        },
        {
          name: "Long Term Brokerage (Bluepeak)",
          category: "brokerage",
          taxType: "afterTax",
          parentCategory: "Portfolio",
          balance: 1540000,
          draw: { withdrawal: 158000 },
          contribution: 30000,
          employerMatch: 0,
          growth: 80000,
        },
      ],
      balanceByTaxType: {
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: 1680000,
        afterTaxBasis: 118000,
      },
      balanceByAccount: accountBalancesFromTaxBuckets({
        preTax: 0,
        taxFree: 0,
        hsa: 0,
        afterTax: 1680000,
        afterTaxBasis: 118000,
      }),
      allAccountsBalance: 1680000,
      slots: [
        {
          category: "brokerage",
          withdrawal: 172000,
          rothWithdrawal: 0,
          traditionalWithdrawal: 0,
          cappedByAccount: false,
          cappedByTaxType: false,
          remainingNeed: 0,
          basisPortion: 12000,
          gainsPortion: 160000,
        },
      ],
      totalWithdrawal: 172000,
      totalTraditionalWithdrawal: 0,
      totalRothWithdrawal: 0,
      // Household-wide figures the withdrawal total is compared against
      // (see the two tests below).
      targetWithdrawal: 200000,
      taxCost: 20000,
      ssTaxCost: 0,
      projectedExpenses: 150000,
      rmdAmount: 50000,
    } as unknown as EngineYearProjection);
  }

  it("rescopes decumulation withdrawal slots to the filtered accounts", () => {
    const result = filterYearByParentCategory(makeDecumYear(), "Retirement");
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    const brokSlot = result.slots.find((s) => s.category === "brokerage")!;
    // Only the Retirement-parented account's $14,000 — not the
    // Portfolio-parented account's $158,000 — should remain.
    expect(brokSlot.withdrawal).toBeCloseTo(14000, 2);
    expect(result.totalWithdrawal).toBeCloseTo(14000, 2);
  });

  it("keeps the filtered withdrawal consistent with the filtered balance", () => {
    const result = filterYearByParentCategory(makeDecumYear(), "Retirement");
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    const brokSlot = result.slots.find((s) => s.category === "brokerage")!;
    // The filtered balance ($140,000) exceeds what the filtered
    // withdrawal took out of it this year; the household-wide withdrawal
    // ($172,000) would not.
    expect(brokSlot.withdrawal).toBeLessThan(result.balanceByTaxType.afterTax);
  });

  it("prorates basis/gains portions by the same withdrawal ratio", () => {
    const result = filterYearByParentCategory(makeDecumYear(), "Retirement");
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    const brokSlot = result.slots.find((s) => s.category === "brokerage")!;
    const ratio = 14000 / 172000;
    expect(brokSlot.basisPortion).toBeCloseTo(12000 * ratio, 1);
    expect(brokSlot.gainsPortion).toBeCloseTo(160000 * ratio, 1);
  });

  // targetWithdrawal and taxCost scale by the same ratio as the withdrawal,
  // so a fully funded view never compares as underfunded against a
  // household-wide target.
  it("tax on Social Security stays whole: only the withdrawal's tax is rescoped", () => {
    const ratio = 14000 / 172000;
    const base = makeDecumYear();
    if (base.phase !== "decumulation") throw new Error("expected decumulation");
    const result = filterYearByParentCategory(
      { ...base, ssTaxCost: 5000 },
      "Retirement",
    );
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    expect(result.taxCost).toBeCloseTo(15000 * ratio + 5000, 1);
  });

  it("rescopes targetWithdrawal and taxCost by the same ratio as totalWithdrawal", () => {
    const result = filterYearByParentCategory(makeDecumYear(), "Retirement");
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    const ratio = 14000 / 172000;
    expect(result.targetWithdrawal).toBeCloseTo(200000 * ratio, 1);
    expect(result.taxCost).toBeCloseTo(20000 * ratio, 1);
    // The filtered totalWithdrawal doesn't read as underfunded against its
    // own (also filtered) target.
    expect(result.totalWithdrawal).toBeGreaterThanOrEqual(
      result.targetWithdrawal * 0.75,
    );
  });

  it("leaves projectedExpenses and rmdAmount at their real household-wide values", () => {
    const result = filterYearByParentCategory(makeDecumYear(), "Retirement");
    if (result.phase !== "decumulation")
      throw new Error("expected decumulation");
    // RMD is an IRS obligation on the whole Traditional balance, and
    // projectedExpenses is the household's stated need: neither shrinks
    // with the page's account view.
    expect(result.projectedExpenses).toBe(150000);
    expect(result.rmdAmount).toBe(50000);
  });
});
