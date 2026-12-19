/** What each view and the savings rate read of an ended job's line. Invented figures only. */
import { describe, expect, it } from "vitest";
import {
  cardsIn,
  endedJobMoneyIn,
  withCardsIn,
} from "@/lib/pure/contributions/ended-job-money";
import {
  countedPeople,
  householdSavings,
} from "@/lib/pure/contributions/savings-rate";

const planned = { employeeContrib: 4000, totalContrib: 4000 };
const none = { employeeContrib: 0, totalContrib: 0 };
const card = {
  parentCategory: "Retirement",
  employeeContrib: 4000,
  tradContrib: 4000,
  taxFreeContrib: 0,
  afterTaxContrib: 0,
  hsaContrib: 0,
  views: { projected: planned, blended: planned, ytd: planned },
  endedJob: undefined,
};
const soFar = { employeeContrib: 1000, totalContrib: 1000 };
const line = {
  ...card,
  employeeContrib: 0,
  tradContrib: 0,
  views: { projected: none, blended: soFar, ytd: soFar },
  endedJob: { preTax: 0, taxFree: 1000, afterTax: 0, hsa: 0 },
};

describe("cardsIn", () => {
  it("leaves an ended job's line out of Projected only", () => {
    expect(cardsIn([card, line], "projected")).toEqual([card]);
    expect(cardsIn([card, line], "ytd")).toEqual([card, line]);
    expect(withCardsIn([{ accountTypes: [line] }], "projected")).toEqual([
      { accountTypes: [] },
    ]);
  });
});

describe("endedJobMoneyIn", () => {
  it("adds the lines' money by tax side, $0 in Projected", () => {
    expect(endedJobMoneyIn([card, line, line], "blended")).toEqual({
      preTax: 0,
      taxFree: 2000,
      afterTax: 0,
      hsa: 0,
      total: 2000,
    });
    expect(endedJobMoneyIn([line], "projected").total).toBe(0);
  });
});

describe("householdSavings with an ended job's line", () => {
  const view = (saved: number) => ({
    retirementWithoutMatch: saved,
    retirementWithMatch: saved,
    portfolioWithoutMatch: 0,
    portfolioWithMatch: 0,
    compensation: 50_000,
  });
  const person = {
    accountTypes: [card, line],
    totals: {
      views: { projected: view(4000), blended: view(5000), ytd: view(5000) },
    },
  };

  it("keeps each tax side's own money: 8% pre-tax, and the line's 2% Roth", () => {
    const { rate, groups } = householdSavings([person], [], "ytd", {
      excludeMatch: true,
    });
    expect(rate).toBeCloseTo(0.1, 10);
    expect(groups[0]!.lines).toEqual([
      { key: "preTax", share: 0.08 },
      { key: "taxFree", share: 0.02 },
    ]);
  });

  it("counts a person with no current job who has a line", () => {
    const jobless = { result: null, accountTypes: [line] };
    const empty = { result: null, accountTypes: [] };
    const employed = { result: {}, accountTypes: [] };
    expect(countedPeople([jobless, empty, employed])).toEqual([
      jobless,
      employed,
    ]);
  });
});
