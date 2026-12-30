/** Missing basis. Invented figures only. */
import { describe, it, expect } from "vitest";
import {
  findMissingCostBasis,
  missingCostBasisWarning,
  missingRothBasisNotes,
  unrealizedGainOf,
} from "@/lib/pure/accounts/basis-consistency";

describe("unrealizedGainOf", () => {
  const paid = { balance: 5000, costBasis: "4000.00" };
  const notEntered = { balance: 5000, costBasis: "0.00" };

  it("leaves out an account with no basis, whose whole balance isn't gain", () => {
    expect(unrealizedGainOf([paid, notEntered])).toEqual({
      costBasis: 4000,
      unrealized: 1000,
    });
  });

  it("is missing when no account has a basis", () => {
    expect(unrealizedGainOf([notEntered])).toBeNull();
    expect(unrealizedGainOf([])).toBeNull();
  });
});

describe("findMissingCostBasis", () => {
  const acct = (category: string, balance: number, costBasis: number) => ({
    category,
    balance,
    costBasis,
  });

  it("flags a brokerage holding money with no basis", () => {
    const a = acct("brokerage", 25000, 0);
    expect(findMissingCostBasis([a])).toEqual([a]);
  });

  it("leaves alone a brokerage with basis, an empty one, and non-brokerage accounts", () => {
    expect(
      findMissingCostBasis([
        acct("brokerage", 25000, 1),
        acct("brokerage", 0, 0),
        acct("brokerage", 0.4, 0),
        acct("401k", 90000, 0),
        acct("hsa", 5000, 0),
      ]),
    ).toEqual([]);
  });

  it("names the account and where to fix it", () => {
    const w = missingCostBasisWarning("Joint Brokerage");
    expect(w).toContain("Joint Brokerage has no cost basis entered");
    expect(w).toContain("Basis columns");
  });
});

describe("missingRothBasisNotes", () => {
  type Part = Parameters<typeof missingRothBasisNotes>[0][number];
  const part = (over: Partial<Part> = {}): Part => ({
    name: "Alex's Roth IRA",
    category: "ira",
    taxType: "taxFree",
    balance: 20000,
    ownerPersonId: 1,
    rothBasisMeta: null,
    ...over,
  });

  it("names an owned Roth part holding money with no basis entered: its basis counts as $0", () => {
    expect(missingRothBasisNotes([part(), part()])).toEqual([
      "Alex's Roth IRA has no Roth basis entered, so its basis counts as $0 and early draws from it count as taxed, penalized earnings. Enter its basis on the Tax Buckets page.",
    ]);
  });

  it("leaves alone a part with a basis, no owner, no money, a Traditional side or no Roth basis", () => {
    expect(
      missingRothBasisNotes([
        part({ rothBasisMeta: { year: 2026 } }),
        part({ ownerPersonId: null }),
        part({ ownerPersonId: undefined }),
        part({ balance: 0.4 }),
        part({ taxType: "preTax" }),
        part({ category: "hsa" }),
        part({ category: "brokerage", taxType: "afterTax" }),
      ]),
    ).toEqual([]);
  });
});
