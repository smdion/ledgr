/** Which Performance category an account's year record counts in. Invented accounts. */
import { describe, expect, it } from "vitest";
import {
  buildPerfAccountLookups,
  getEffectiveCategory,
  inPerformanceCategory,
} from "@/lib/pure/investments/annual-rollups";

const lookups = buildPerfAccountLookups([
  { id: 1, accountType: "401k" },
  { id: 2, accountType: "brokerage" },
]);
const record = (performanceAccountId: number | null) => ({
  id: 9,
  performanceAccountId,
  institution: "Example Bank",
  accountLabel: "Example account",
});

describe("a year record's category", () => {
  it("comes from its account's type", () => {
    expect(getEffectiveCategory(record(1), lookups)).toBe("401k/IRA");
    expect(getEffectiveCategory(record(2), lookups)).toBe("Brokerage");
  });

  it("throws, naming the record, when it is linked to no account it can find", () => {
    expect(() => getEffectiveCategory(record(null), lookups)).toThrow(
      /account_performance.id=9 .*null performanceAccountId/,
    );
    expect(() => getEffectiveCategory(record(3), lookups)).toThrow(
      /account_performance.id=9 .*performance_account.id=3/,
    );
  });
});

describe("whether an account counts in a category's row", () => {
  const own = { accountType: "brokerage", parentCategory: "Retirement" };

  it("a Retirement brokerage account counts in Brokerage, Retirement and Portfolio", () => {
    for (const category of ["Brokerage", "Retirement", "Portfolio"])
      expect([category, inPerformanceCategory(own, category)]).toEqual([
        category,
        true,
      ]);
    expect(inPerformanceCategory(own, "HSA")).toBe(false);
  });

  it("a Portfolio brokerage account doesn't count in Retirement", () => {
    const portfolio = { ...own, parentCategory: "Portfolio" };
    expect(inPerformanceCategory(portfolio, "Retirement")).toBe(false);
    expect(inPerformanceCategory(portfolio, "Brokerage")).toBe(true);
  });
});
