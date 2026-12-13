import { describe, expect, it } from "vitest";
import { contributionsReadingOf } from "@/lib/pure/contributions/contributions-reading";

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

const projected = (totalWithoutMatch: number, totalWithMatch: number) => ({
  views: { projected: { totalWithoutMatch, totalWithMatch } },
});

describe("contributionsReadingOf", () => {
  it("passes each card's figures through, outside payroll included, and marks a person with no active job", () => {
    const reading = contributionsReadingOf({
      people: [
        {
          person: { id: 1, name: "Sam" },
          accountTypes: [ira],
          totals: projected(3000, 3000),
          result: {},
        },
        {
          person: { id: 2, name: "Alex" },
          accountTypes: [],
          totals: projected(0, 0),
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
        },
        {
          personId: 2,
          name: "Alex",
          status: "noActiveJob",
          accounts: [],
          totalWithoutMatch: 0,
          totalWithMatch: 0,
        },
      ],
      joint: { accounts: [], totalWithoutMatch: 0, totalWithMatch: 0 },
      notes: ["a note"],
    });
  });
});
