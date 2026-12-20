/* eslint-disable no-restricted-syntax -- as unknown as casts required to build minimal slot/account fixtures without satisfying every unrelated field of the full engine types */
/**
 * Unit tests for the pure data-driven helpers in
 * src/components/retirement-projection/ (bucket-slots, projection-columns, lump-sums, projection-display). Uses the real
 * @/lib/config/account-types module (as other pure-function tests in this
 * repo do, e.g. tests/pure/engine/balance-utils.test.ts) rather than mocking
 * it — these helpers are config-driven and their correctness depends on
 * real category/bucket wiring.
 */
import { describe, it, expect } from "vitest";
import {
  catDisplayLabel,
  formatDiscretionaryTierBreakdown,
} from "@/components/retirement-projection/projection-display";
import {
  lumpSumTaxBucket,
  lumpSumsForBucket,
  lumpSumsForCategory,
  lumpSumTotal,
} from "@/components/retirement-projection/table/lump-sums";
import {
  itemTaxType,
  colKeyParts,
  colBalance,
  percentOf,
  proRateMonths,
  specFrac,
  matchFracOf,
  computeAccountSplits,
} from "@/components/retirement-projection/table/projection-columns";
import { computeColumnChange } from "@/components/retirement-projection/table/column-year.model";
import {
  filterSpecsForBucket,
  bucketSlotMap,
} from "@/components/retirement-projection/table/bucket-slots";
import { safeDivide } from "@/lib/utils/math";
import { accountBalancesFromTaxBuckets } from "../../pure/fixtures/tax-bucket-split";
import { getAllCategories } from "@/lib/config/account-types";
import type { LumpSum } from "@/lib/pure/engine/types";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

describe("catDisplayLabel", () => {
  it("includes the core account categories", () => {
    expect(getAllCategories()).toContain("401k");
    expect(getAllCategories()).toContain("ira");
    expect(getAllCategories()).toContain("hsa");
    expect(getAllCategories()).toContain("brokerage");
  });

  it("has a display label for every category", () => {
    for (const cat of getAllCategories()) {
      expect(typeof catDisplayLabel[cat]).toBe("string");
      expect(catDisplayLabel[cat]!.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// itemTaxType
// ---------------------------------------------------------------------------

describe("itemTaxType", () => {
  it("returns undefined for categories that don't support a roth split", () => {
    expect(itemTaxType("brokerage", "roth")).toBeUndefined();
  });

  it("returns 'roth' for a roth-split category with a roth taxField", () => {
    expect(itemTaxType("401k", "roth")).toBe("roth");
    expect(itemTaxType("401k", "tax_free")).toBe("roth");
  });

  it("returns 'traditional' for a roth-split category with a non-roth taxField", () => {
    expect(itemTaxType("401k", "traditional")).toBe("traditional");
    expect(itemTaxType("401k", undefined)).toBe("traditional");
  });
});

// ---------------------------------------------------------------------------
// colKeyParts
// ---------------------------------------------------------------------------

describe("colKeyParts", () => {
  it("parses a plain category key with no treatment", () => {
    expect(colKeyParts("brokerage")).toEqual({
      category: "brokerage",
      treatment: null,
    });
  });

  it("parses a '_trad' suffix as traditional", () => {
    const result = colKeyParts("401k_trad");
    expect(result.category).toBe("401k");
    expect(result.treatment).toBe("traditional");
  });

  it("parses a '_roth' suffix as roth", () => {
    const result = colKeyParts("401k_roth");
    expect(result.category).toBe("401k");
    expect(result.treatment).toBe("roth");
  });
});

// ---------------------------------------------------------------------------
// colBalance
// ---------------------------------------------------------------------------

describe("colBalance", () => {
  it("returns the total balance for a plain (untreated) column key", () => {
    const ba = accountBalancesFromTaxBuckets({
      preTax: 0,
      taxFree: 0,
      hsa: 15000,
      afterTax: 0,
      afterTaxBasis: 0,
    });
    expect(colBalance(ba, "hsa")).toBe(15000);
  });

  it("returns 0 for a category with no balance entry at all (not just a zero-valued one)", () => {
    // accountBalancesFromTaxBuckets always populates every category (even
    // with a zero-valued structure), so it can't exercise the truly-missing
    // -key branch (`if (!balance) return 0`) — construct a partial object
    // directly to hit that branch specifically.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- intentionally partial to omit the "hsa" key entirely
    const ba = {} as any;
    expect(colBalance(ba, "hsa")).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// safeDivide
// ---------------------------------------------------------------------------

describe("safeDivide", () => {
  it("divides normally when the denominator is nonzero", () => {
    expect(safeDivide(10, 4)).toBe(2.5);
  });

  it("returns 0 when the denominator is exactly 0", () => {
    expect(safeDivide(10, 0)).toBe(0);
  });

  it("returns 0 for 0/0", () => {
    expect(safeDivide(0, 0)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// filterSpecsForBucket
// ---------------------------------------------------------------------------

describe("filterSpecsForBucket", () => {
  it("filters specs to only the matching category for a category-filtered bucket", () => {
    const specs = [
      { category: "hsa", taxTreatment: "hsa" },
      { category: "401k", taxTreatment: "pre_tax" },
    ];
    expect(filterSpecsForBucket(specs, "hsa")).toEqual([
      { category: "hsa", taxTreatment: "hsa" },
    ]);
  });

  it("excludes single-bucket categories from preTax/taxFree bucket filtering", () => {
    const specs = [
      { category: "hsa", taxTreatment: "hsa" },
      { category: "401k", taxTreatment: "pre_tax" },
    ];
    const result = filterSpecsForBucket(specs, "preTax");
    expect(result.map((s) => s.category)).toEqual(["401k"]);
  });
});

// ---------------------------------------------------------------------------
// percentOf / proRateMonths
// ---------------------------------------------------------------------------

describe("percentOf", () => {
  it("computes a rounded percentage", () => {
    expect(percentOf(25, 100)).toBe(25);
    expect(percentOf(1, 3)).toBe(33);
  });

  it("returns 0 when total is 0", () => {
    expect(percentOf(10, 0)).toBe(0);
  });
});

describe("proRateMonths", () => {
  it("rounds a fraction of the year to whole months", () => {
    expect(proRateMonths(0.5)).toBe(6);
    expect(proRateMonths(1)).toBe(12);
    expect(proRateMonths(0)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// specFrac / matchFracOf
// ---------------------------------------------------------------------------

describe("specFrac", () => {
  it("divides baseAnnual by specTotal when specTotal > 0", () => {
    expect(specFrac({ baseAnnual: 25, specTotal: 100, specCount: 4 })).toBe(
      0.25,
    );
  });

  it("falls back to 1/specCount when specTotal is 0 but specCount > 0", () => {
    expect(specFrac({ baseAnnual: 0, specTotal: 0, specCount: 4 })).toBe(0.25);
  });

  it("falls back to 1 when both specTotal and specCount are 0", () => {
    expect(specFrac({ baseAnnual: 0, specTotal: 0, specCount: 0 })).toBe(1);
  });
});

describe("matchFracOf", () => {
  it("divides matchAnnual by allMatchAnnual", () => {
    expect(matchFracOf({ matchAnnual: 25, allMatchAnnual: 100 })).toBe(0.25);
  });

  it("returns 0 when allMatchAnnual is 0", () => {
    expect(matchFracOf({ matchAnnual: 25, allMatchAnnual: 0 })).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// computeColumnChange
// ---------------------------------------------------------------------------

describe("computeColumnChange", () => {
  const identityDeflate = (v: number) => v;

  it("computes displayChange as contrib + growth when there is no prior year", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 10000,
      year: 2026,
      prev: null,
      splitContribution: 1000,
      splitGrowth: 500,
      splitWithdrawal: 0,
    });
    expect(result.displayChange).toBe(1500);
    expect(result.displayContribution).toBe(1000);
    expect(result.displayGrowth).toBe(500);
    expect(result.boyBalance).toBe(8500);
  });

  it("computes displayChange as the balance delta when there is a prior year", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 12000,
      year: 2027,
      prev: { balance: 10000, year: 2026 },
      splitContribution: 1500,
      splitGrowth: 500,
      splitWithdrawal: 0,
    });
    expect(result.displayChange).toBe(2000);
    expect(result.boyBalance).toBe(10000);
  });

  it("takes money out of a year with no prior year, as a retirement year draws it", () => {
    const result = computeColumnChange({
      deflate: identityDeflate,
      balance: 10000,
      year: 2040,
      prev: null,
      splitContribution: 0,
      splitGrowth: 600,
      splitWithdrawal: 2000,
    });
    expect(result.displayChange).toBe(-1400);
    expect(result.displayWithdrawal).toBe(2000);
    expect(result.boyBalance).toBe(11400);
  });

  it("deflates a year's close by the date it closes, and with no year before, its start as the year's flows", () => {
    const deflate = (v: number, year: number, at?: "end") =>
      v / Math.pow(1.03, year - 2026 + (at === "end" ? 1 : 0));
    const [balance, growth, withdrawal, year] = [
      98765.43, 4321.09, 12345.67, 2041,
    ];
    const result = computeColumnChange({
      deflate,
      balance,
      year,
      prev: null,
      splitContribution: 0,
      splitGrowth: growth,
      splitWithdrawal: withdrawal,
    });
    const start = deflate(balance - growth + withdrawal, year);
    expect(result.boyBalance).toBe(start);
    expect(result.displayChange).toBe(deflate(balance, year, "end") - start);
  });
});

// ---------------------------------------------------------------------------
// computeAccountSplits
// ---------------------------------------------------------------------------

describe("computeAccountSplits", () => {
  it("lists a part with its money in and growth", () => {
    const accounts = [
      {
        accountKey: "acct:1:401k::preTax::1",
        name: "My 401k",
        category: "401k",
        taxType: "preTax",
        balance: 10000,
        contribution: 500,
        employerMatch: 100,
        growth: 50,
      },
    ] as unknown as Parameters<typeof computeAccountSplits>[0];
    const result = computeAccountSplits(accounts);
    expect(result).toHaveLength(1);
    expect(result[0]!.contribution).toBe(600);
    expect(result[0]!.growth).toBe(50);
  });

  it("lists an account drawn to empty this year, and leaves out one that held and moved nothing", () => {
    const drawnOut = {
      accountKey: "acct:2:ira::preTax::1",
      name: "Drawn IRA",
      category: "ira",
      taxType: "preTax",
      balance: 0,
      contribution: 0,
      employerMatch: 0,
      growth: 0,
      draw: { withdrawal: 4000 },
    };
    const idle = {
      ...drawnOut,
      accountKey: "acct:3:ira::preTax::1",
      name: "Idle IRA",
      draw: undefined,
    };
    const accounts = [drawnOut, idle] as unknown as Parameters<
      typeof computeAccountSplits
    >[0];
    expect(computeAccountSplits(accounts).map((s) => s.name)).toEqual([
      "Drawn IRA",
    ]);
  });

  it("lists two same-named accounts of one owner apart", () => {
    const brokerage = (accountKey: string, balance: number) => ({
      accountKey,
      name: "Emery Brokerage",
      category: "brokerage",
      taxType: "afterTax",
      balance,
      contribution: 0,
      employerMatch: 0,
      growth: 0,
    });
    const accounts = [
      brokerage("acct:1:brokerage::afterTax::1", 40000),
      brokerage("acct:2:brokerage::afterTax::1", 60000),
    ] as unknown as Parameters<typeof computeAccountSplits>[0];
    expect(computeAccountSplits(accounts).map((s) => s.balance)).toEqual([
      40000, 60000,
    ]);
  });

  it("excludes zero-balance, zero-contribution, zero-growth accounts", () => {
    const accounts = [
      {
        name: "Empty",
        category: "brokerage",
        taxType: "afterTax",
        balance: 0,
        contribution: 0,
        employerMatch: 0,
        growth: 0,
      },
    ] as unknown as Parameters<typeof computeAccountSplits>[0];
    expect(computeAccountSplits(accounts)).toHaveLength(0);
  });

  it("counts the brokerage ramp in the account's money in, as its column does", () => {
    const accounts = [
      {
        accountKey: "acct:9:brokerage::afterTax::1",
        name: "Portfolio Brokerage",
        category: "brokerage",
        taxType: "afterTax",
        parentCategory: "Portfolio",
        balance: 6000,
        contribution: 6000,
        employerMatch: 0,
        growth: 0,
        rampContribution: 1000,
      },
    ] as unknown as Parameters<typeof computeAccountSplits>[0];
    expect(computeAccountSplits(accounts)[0]!.contribution).toBe(6000);
  });
});

// ---------------------------------------------------------------------------
// Lump sum helpers
// ---------------------------------------------------------------------------

describe("lumpSumTaxBucket", () => {
  it("returns taxFree for a roth-taxType lump sum targeting a roth_traditional account", () => {
    const ls: LumpSum = {
      amount: 1000,
      targetAccount: "401k",
      taxType: "roth",
    };
    expect(lumpSumTaxBucket(ls)).toBe("taxFree");
  });

  it("returns preTax for a traditional-taxType lump sum targeting a roth_traditional account", () => {
    const ls: LumpSum = {
      amount: 1000,
      targetAccount: "401k",
      taxType: "traditional",
    };
    expect(lumpSumTaxBucket(ls)).toBe("preTax");
  });

  it("returns hsa for a single_bucket hsa lump sum", () => {
    const ls: LumpSum = { amount: 1000, targetAccount: "hsa" };
    expect(lumpSumTaxBucket(ls)).toBe("hsa");
  });

  it("returns afterTax for a basis_tracking brokerage lump sum", () => {
    const ls: LumpSum = { amount: 1000, targetAccount: "brokerage" };
    expect(lumpSumTaxBucket(ls)).toBe("afterTax");
  });
});

describe("lumpSumsForBucket / lumpSumsForCategory / lumpSumTotal", () => {
  const lumpSums: LumpSum[] = [
    { amount: 1000, targetAccount: "401k", taxType: "traditional" },
    { amount: 500, targetAccount: "401k", taxType: "roth" },
    { amount: 2000, targetAccount: "brokerage" },
  ];

  it("filters lump sums by resolved tax bucket", () => {
    expect(lumpSumsForBucket(lumpSums, "preTax")).toHaveLength(1);
    expect(lumpSumsForBucket(lumpSums, "taxFree")).toHaveLength(1);
    expect(lumpSumsForBucket(lumpSums, "afterTax")).toHaveLength(1);
  });

  it("filters lump sums by target account category", () => {
    expect(lumpSumsForCategory(lumpSums, "401k")).toHaveLength(2);
    expect(lumpSumsForCategory(lumpSums, "brokerage")).toHaveLength(1);
  });

  it("sums the total lump sum amount", () => {
    expect(lumpSumTotal(lumpSums)).toBe(3500);
  });

  it("sums to 0 for an empty list", () => {
    expect(lumpSumTotal([])).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// bucketSlotMap sanity (data-driven table shape)
// ---------------------------------------------------------------------------

describe("bucketSlotMap", () => {
  it("has entries for preTax and taxFree", () => {
    expect(bucketSlotMap.preTax).toBeDefined();
    expect(bucketSlotMap.taxFree).toBeDefined();
  });

  it("has an entry for every single-bucket category's tax bucket key", () => {
    // hsa is a known single-bucket category
    expect(bucketSlotMap.hsa).toBeDefined();
    expect(bucketSlotMap.hsa!.categoryFilter).toBe("hsa");
  });
});

// ---------------------------------------------------------------------------
// formatDiscretionaryTierBreakdown — "why was this account used" tooltips
// ---------------------------------------------------------------------------

describe("formatDiscretionaryTierBreakdown", () => {
  it("returns undefined for an empty/missing breakdown", () => {
    expect(formatDiscretionaryTierBreakdown(undefined)).toBeUndefined();
    expect(formatDiscretionaryTierBreakdown([])).toBeUndefined();
  });

  it("labels a 0%-cost tier as 'cheapest available', not free/0% (avoids clashing with a 'taxable' note shown alongside it)", () => {
    const result = formatDiscretionaryTierBreakdown([
      { source: "brokerage", costRate: 0, amount: 5000 },
    ]);
    expect(result).toContain("cheapest available");
    expect(result).not.toContain("free");
    expect(result).not.toContain("0.0%");
  });

  it("formats a priced tier's cost as cents of tax per dollar drawn", () => {
    const result = formatDiscretionaryTierBreakdown([
      { source: "brokerage", costRate: 0.188, amount: 3000 },
    ]);
    expect(result).toContain("about 18.8¢ of tax per dollar drawn");
  });

  it("joins multiple tiers in draw order with an arrow", () => {
    const result = formatDiscretionaryTierBreakdown([
      { source: "brokerage", costRate: 0, amount: 74100 },
      { source: "roth", costRate: 0, amount: 20000 },
      { source: "brokerage", costRate: 0.15, amount: 15000 },
    ])!;
    const brokerageFreeIdx = result.indexOf("Brokerage (cheapest available");
    const rothFreeIdx = result.indexOf("Roth (cheapest available");
    const brokeragePricedIdx = result.indexOf(
      "Brokerage (about 15¢ of tax per dollar drawn, on its long-term gains)",
    );
    expect(brokerageFreeIdx).toBeGreaterThanOrEqual(0);
    expect(rothFreeIdx).toBeGreaterThan(brokerageFreeIdx);
    expect(brokeragePricedIdx).toBeGreaterThan(rothFreeIdx);
  });
});
