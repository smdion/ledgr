/** The tax years resolveTaxYear gives the projection, and the rate table it prices tax on. */
import { describe, expect, it } from "vitest";
import {
  shippedRateTable,
  shippedRateTables,
  taxDataBrackets,
  taxDataLimitMap,
  taxDataLimits,
  taxDataWithholding,
} from "../../helpers/tax-data";
import { resolveTaxYear } from "@/lib/pure/tax/resolve-tax-year";
import type { TaxParamsRowSets } from "@/lib/pure/tax/resolve-tax-params";

function resolve(
  withholding: TaxParamsRowSets["withholdingBrackets"],
  asOfYear = Math.max(...withholding.map((r) => r.taxYear)),
) {
  const years = [...new Set(withholding.map((r) => r.taxYear))];
  return resolveTaxYear(
    "MFJ",
    [],
    null,
    years.map((taxYear) => ({ taxYear, version: 1 })),
    taxDataLimits(),
    withholding,
    taxDataBrackets("ltcg") as TaxParamsRowSets["ltcgBrackets"],
    taxDataBrackets("irmaa") as TaxParamsRowSets["irmaaBrackets"],
    asOfYear,
    shippedRateTables(),
  );
}

describe("resolveTaxYear — the stored years before the newest", () => {
  const stored = taxDataWithholding();
  const storedYears = [...new Set(stored.map((r) => r.taxYear))].sort();
  const newest = storedYears.at(-1)!;
  const before = newest - 1;

  it("resolves each stored year from the as-of year on, oldest first", () => {
    const { earlierTaxYears, latestTaxYear } = resolve(stored, before - 1);
    expect(latestTaxYear).toBe(newest);
    expect(earlierTaxYears.map((y) => y.latestTaxYear)).toEqual([
      before - 1,
      before,
    ]);
    const limits = earlierTaxYears[1]!.limitsMap;
    expect(limits["standard_deduction_mfj"]).toBe(
      taxDataLimitMap().get(`${before}:standard_deduction_mfj`),
    );
  });

  it("has none when the as-of year is the newest", () => {
    expect(resolve(stored, newest).earlierTaxYears).toEqual([]);
  });

  it("reads a table a year lacks from that table's newest earlier year", () => {
    const withoutBefore = stored.filter((r) => r.taxYear !== before);
    const { earlierTaxYears } = resolve(withoutBefore, before);
    // Limits still store `before`; its withholding comes from the year
    // before it (`sectionYears`).
    expect(earlierTaxYears.map((y) => y.latestTaxYear)).toEqual([before]);
    expect(earlierTaxYears[0]!.sectionYears.withholding).toBe(before - 1);
  });
});

describe("resolveTaxYear — the income tax rate table", () => {
  it("is the year's rate table, whatever the stored withholding tables say", () => {
    const edited = taxDataWithholding().map((r) => ({
      ...r,
      brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.5 }],
    }));
    const { bracketData, latestTaxYear } = resolve(edited);
    expect(bracketData).toEqual(shippedRateTable("MFJ", latestTaxYear));
  });
});
