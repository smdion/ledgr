/** What a budget line's name suggests it counts as. The expected kinds come from the lists on Dave
 *  Ramsey's "Monthly Cash Flow Plan". */
import { describe, expect, it } from "vitest";
import { BUDGET_TEMPLATE } from "@/lib/config/budget-template";
import { suggestCountsAs } from "@/lib/pure/budget/suggest-counts-as";

describe("[HH-31] suggestCountsAs", () => {
  it.each([
    ["Mortgage/Rent", "housing"],
    ["Home repairs", "housing"],
    ["Water/Sewer", "utilities"],
    ["Cell Phone", "utilities"],
    ["Groceries", "food"],
    ["Car: repairs", "transportation"],
    ["Car payment", "debts"],
    ["Student Loans", "debts"],
    ["Car Insurance", "insurance"],
    ["Health insurance", "insurance"],
    ["Pet food", "personal"],
    ["Church", "giving"],
    // The starter budget's two lines in "Not in Emergency Fund", which an upgrade leaves unsorted.
    ["Giving", "giving"],
    ["Investments", "saving"],
    ["Emergency Fund", "saving"],
    ["Dentist", "medical"],
    ["Kids' clothes", "clothing"],
    ["Summer vacation", "recreation"],
  ])("%s suggests %s", (name, countsAs) => {
    expect(suggestCountsAs(name)).toBe(countsAs);
  });

  // "Gas" is fuel or heating, and "Carpets" holds "car" and "pets" only as parts of a word.
  it.each(["Gas", "Misc", "Carpets", "", "???"])(
    "%j suggests nothing",
    (name) => {
      expect(suggestCountsAs(name)).toBeNull();
    },
  );

  it("never disagrees with the budget template's own lines", () => {
    const wrong = BUDGET_TEMPLATE.filter(({ subcategory, countsAs }) => {
      const suggested = suggestCountsAs(subcategory);
      return suggested !== null && suggested !== countsAs;
    });
    expect(wrong).toEqual([]);
  });
});
