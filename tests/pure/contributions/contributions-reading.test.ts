import { describe, expect, it } from "vitest";
import {
  contributionsReadingOf,
  personSavingsRate,
} from "@/lib/pure/contributions/contributions-reading";

const ira = {
  accountType: "IRA",
  categoryKey: "ira",
  parentCategory: "Retirement",
  employeeContrib: 3000,
  employerMatch: 0,
  payrollDeductedContrib: 0,
  nonPayrollContrib: 3000,
  bonusContrib: 0,
};

/** The same totals in every view: pay, and the saving all in Retirement. */
const view = (pay: number, withoutMatch: number, withMatch: number) => ({
  compensation: pay,
  retirementWithoutMatch: withoutMatch,
  retirementWithMatch: withMatch,
  portfolioWithoutMatch: 0,
  portfolioWithMatch: 0,
  totalWithoutMatch: withoutMatch,
  totalWithMatch: withMatch,
});
const projected = (pay: number, withoutMatch: number, withMatch: number) => {
  const v = view(pay, withoutMatch, withMatch);
  return { views: { projected: v, blended: v, ytd: v } };
};
/** What the reading sends of `projected`'s views. */
const saved = (pay: number, withoutMatch: number, withMatch: number) => {
  const v = {
    pay,
    retirement: { withoutMatch, withMatch },
    portfolio: { withoutMatch: 0, withMatch: 0 },
  };
  return { projected: v, blended: v, ytd: v };
};

describe("personSavingsRate", () => {
  const one = {
    pay: 100_000,
    retirement: { withoutMatch: 8000, withMatch: 11_000 },
    portfolio: { withoutMatch: 2000, withMatch: 2000 },
  };
  it("counts the match and Portfolio money as the switches say", () => {
    const at = (excludeMatch: boolean, includePortfolio: boolean) =>
      personSavingsRate(one, { excludeMatch, includePortfolio });
    expect(at(false, true)).toBeCloseTo(0.13);
    expect(at(true, true)).toBeCloseTo(0.1);
    expect(at(true, false)).toBeCloseTo(0.08);
  });
  it("is 0 with no pay", () => {
    expect(
      personSavingsRate(
        { ...one, pay: 0 },
        { excludeMatch: false, includePortfolio: true },
      ),
    ).toBe(0);
  });
});

describe("contributionsReadingOf", () => {
  it("counts a person with no current job who pays in on their own", () => {
    const { people } = contributionsReadingOf({
      people: [
        {
          person: { id: 1, name: "Sam" },
          accountTypes: [ira],
          totals: projected(0, 3000, 3000),
          result: null,
        },
      ],
      jointAccountTypes: [],
      jointTotals: { totalWithoutMatch: 0, totalWithMatch: 0 },
      unknownTypeNotes: [],
    });
    expect(people).toMatchObject([
      { status: "counted", accounts: [{ employee: 3000 }] },
    ]);
  });

  it("passes each card's figures through, outside payroll included, and marks a person with no active job", () => {
    const reading = contributionsReadingOf({
      people: [
        {
          person: { id: 1, name: "Sam" },
          accountTypes: [ira],
          totals: projected(60_000, 3000, 3000),
          result: {},
        },
        {
          person: { id: 2, name: "Alex" },
          // An ended job's line isn't in Projected, so it isn't sent.
          accountTypes: [
            {
              ...ira,
              employeeContrib: 0,
              nonPayrollContrib: 0,
              endedJob: { preTax: 900, taxFree: 0, afterTax: 0, hsa: 0 },
            },
          ],
          totals: projected(0, 0, 0),
          result: null,
        },
      ],
      jointAccountTypes: [],
      jointTotals: { totalWithoutMatch: 0, totalWithMatch: 0 },
      unknownTypeNotes: ["a note"],
    });
    expect(reading).toEqual({
      people: [
        {
          personId: 1,
          name: "Sam",
          status: "counted",
          accounts: [
            {
              label: "IRA",
              accountType: "ira",
              parentCategory: "Retirement",
              employee: 3000,
              throughPayroll: 0,
              outsidePayroll: 3000,
              fromBonus: 0,
              employerMatch: 0,
            },
          ],
          totalWithoutMatch: 3000,
          totalWithMatch: 3000,
          views: saved(60_000, 3000, 3000),
        },
        {
          personId: 2,
          name: "Alex",
          status: "noActiveJob",
          accounts: [],
          totalWithoutMatch: 0,
          totalWithMatch: 0,
          views: saved(0, 0, 0),
        },
      ],
      joint: { accounts: [], totalWithoutMatch: 0, totalWithMatch: 0 },
      notes: ["a note"],
    });
  });
});
