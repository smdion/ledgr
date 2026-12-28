/**
 * Turning a budget item into a fund: each Budget Profile's total stays what it was, as a
 * line or as what the fund gets, and a line that stands for something else stays.
 */
import { describe, expect, it } from "vitest";
import {
  planItemToFund,
  type ConvertedItem,
} from "@/lib/pure/budget/item-to-fund";

const PROFILES = [
  { id: 1, name: "Household", columnLabels: ["A", "B"], columnMonths: null },
  { id: 2, name: "Lean Year", columnLabels: ["Only"], columnMonths: null },
  { id: 3, name: "Relocated", columnLabels: ["Only"], columnMonths: null },
];

const line = (over: Partial<ConvertedItem>): ConvertedItem => ({
  id: 10,
  profileId: 1,
  amounts: [250, 200],
  contributionAccountId: null,
  mortgageLoanId: null,
  links: [],
  ...over,
});

const plan = (other: Partial<ConvertedItem>) =>
  planItemToFund(
    10,
    [],
    [line({}), line({ id: 20, profileId: 2, amounts: [150], ...other })],
    PROFILES,
    1,
  );

describe("planItemToFund", () => {
  it("gives the fund each profile's own amount, and $0 where there is no line", () => {
    expect(plan({})).toEqual([
      {
        profileId: 1,
        profileName: "Household",
        monthly: 200,
        line: { id: 10, removed: true },
      },
      {
        profileId: 2,
        profileName: "Lean Year",
        monthly: 150,
        line: { id: 20, removed: true },
      },
      { profileId: 3, profileName: "Relocated", monthly: 0, line: null },
    ]);
  });

  it.each([
    ["a contribution", { contributionAccountId: 5 }],
    ["a loan", { mortgageLoanId: 5 }],
    ["a budget-app category the fund isn't linked to", { links: ["ynab:x"] }],
  ])("keeps another profile's line linked to %s, once", (_, link) => {
    expect(plan(link)[1]).toMatchObject({
      monthly: 0,
      line: { id: 20, removed: false },
    });
  });
});
