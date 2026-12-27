/** Two years' tax figures side by side. Invented figures. */
import { describe, expect, it } from "vitest";
import { totalsByTaxType } from "@/lib/pure/net-worth/tax-location";
import { taxRows, type TaxYear } from "@/lib/pure/net-worth/year-compare-taxes";

const YEAR: TaxYear = {
  grossIncome: 200_000,
  combinedAgi: 170_000,
  taxesPaid: 25_500,
  effectiveTaxRate: 0.15,
  portfolioByTaxLocation: {
    retirement: { preTax: 90_000, taxFree: 30_000 },
    portfolio: { afterTax: 40_000, taxFree: 5_000 },
  },
};
const byName = (rows: ReturnType<typeof taxRows>) =>
  Object.fromEntries(rows.map((r) => [r.name, r]));

describe("totalsByTaxType", () => {
  it("adds both locations, and is empty with no split", () => {
    expect([...totalsByTaxType(YEAR.portfolioByTaxLocation)]).toEqual([
      ["preTax", 90_000],
      ["taxFree", 35_000],
      ["afterTax", 40_000],
    ]);
    expect(totalsByTaxType(null).size).toBe(0);
  });
});

describe("taxRows", () => {
  it("puts each year's figures and balances side by side", () => {
    const rows = taxRows({
      earlier: YEAR,
      later: { ...YEAR, taxesPaid: 30_600, effectiveTaxRate: 0.18 },
    });
    expect(rows.map((r) => [r.label, r.later])).toEqual([
      ["Gross income", 200_000],
      ["AGI", 170_000],
      ["Taxes paid", 30_600],
      ["Effective tax rate", 0.18],
      ["Traditional balance", 90_000],
      ["Roth balance", 35_000],
      ["After-tax balance", 40_000],
    ]);
    const { taxesPaid, effectiveRate } = byName(rows);
    expect(taxesPaid!.change).toBe(5_100);
    expect(effectiveRate!.unit).toBe("rate");
    expect(effectiveRate!.change).toBeCloseTo(0.03, 10);
  });

  it("shows an AGI of 0, a missing figure and a missing split as missing", () => {
    const rows = taxRows({
      earlier: {
        grossIncome: null,
        combinedAgi: 0,
        taxesPaid: null,
        effectiveTaxRate: null,
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      },
      later: YEAR,
    });
    for (const row of rows)
      expect([row.name, row.earlier, row.change]).toEqual([
        row.name,
        null,
        null,
      ]);
  });

  it("counts a tax type the split doesn't name as $0, and shows an HSA or an unknown type only when held", () => {
    const later = {
      ...YEAR,
      portfolioByTaxLocation: {
        retirement: { preTax: 1_000, hsa: 200, inventedType: 50 },
        portfolio: {},
      },
    };
    const rows = byName(taxRows({ earlier: YEAR, later }));
    expect(rows.taxFree).toMatchObject({ earlier: 35_000, later: 0 });
    expect(rows.hsa).toMatchObject({ earlier: 0, later: 200 });
    expect(rows.otherTaxType).toMatchObject({ earlier: 0, later: 50 });
  });

  it("has nothing for a year with no record", () => {
    for (const row of taxRows({ earlier: null, later: YEAR }))
      expect([row.earlier, row.change]).toEqual([null, null]);
  });
});
