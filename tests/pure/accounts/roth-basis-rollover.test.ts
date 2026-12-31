/** Roth basis by year: which row is current, and what a year's close carries into the next. */
import { describe, it, expect } from "vitest";
import {
  selectCurrentRothBasisRow,
  buildCurrentRothBasisMap,
  computeRothBasisRollover,
  type RothBasisRollupRow,
} from "@/lib/pure/accounts/roth-basis-rollover";

function row(overrides: Partial<RothBasisRollupRow>): RothBasisRollupRow {
  return {
    id: 1,
    performanceAccountId: 100,
    ownerPersonId: 1,
    year: 2025,
    contributionBasis: 10000,
    conversionBasis: 0,
    ...overrides,
  };
}

describe("selectCurrentRothBasisRow", () => {
  it("returns null for an empty history", () => {
    expect(selectCurrentRothBasisRow([])).toBeNull();
  });

  it("takes the latest year's row, whatever the order", () => {
    const rows = [2023, 2025, 2022, 2024].map((year) =>
      row({ id: year, year }),
    );
    expect(selectCurrentRothBasisRow(rows)?.id).toBe(2025);
  });
});

describe("buildCurrentRothBasisMap", () => {
  it("returns an empty map for no rows", () => {
    expect(buildCurrentRothBasisMap([]).size).toBe(0);
  });

  it("selects the current row independently per (account, owner) pair", () => {
    const map = buildCurrentRothBasisMap([
      row({ id: 1, year: 2024 }),
      row({ id: 2, year: 2025 }),
      row({ id: 3, performanceAccountId: 200, ownerPersonId: 2, year: 2023 }),
    ]);
    expect(map.size).toBe(2);
    expect(map.get("100|1")?.id).toBe(2);
    expect(map.get("200|2")?.id).toBe(3);
  });

  it("a pair with no rows at all is simply absent from the map, not present with a null/zero entry", () => {
    expect(buildCurrentRothBasisMap([row({})]).has("999|999")).toBe(false);
  });
});

describe("computeRothBasisRollover", () => {
  it("seeds a next-year row for a pair that has none", () => {
    const rows = [row({ contributionBasis: 15000, conversionBasis: 2500.5 })];
    expect(computeRothBasisRollover(rows, new Set())).toEqual([
      {
        performanceAccountId: 100,
        ownerPersonId: 1,
        year: 2026,
        contributionBasis: "15000.00",
        conversionBasis: "2500.50",
      },
    ]);
  });

  it("seeds only the pairs with no next-year row: one typed before the close stays", () => {
    const rows = [1, 2, 3].map((n) =>
      row({ id: n, performanceAccountId: n * 100, ownerPersonId: n }),
    );
    const seeded = computeRothBasisRollover(rows, new Set(["200|2"]));
    expect(seeded.map((r) => r.performanceAccountId)).toEqual([100, 300]);
  });

  it("never makes a $0 row for a pair with none this year", () => {
    expect(computeRothBasisRollover([], new Set())).toEqual([]);
  });
});
