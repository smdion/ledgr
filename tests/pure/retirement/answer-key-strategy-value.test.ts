/**
 * Answer key: withdrawal strategies are ranked by the after-tax value they leave, in today's
 * dollars, not by tax summed in each year's own dollars. Worked by hand on a fictional retiree
 * with two retirement years. Prices rise 25% between them (price levels 1 and 1.25), and both
 * strategies spend $50,000 a year in today's dollars ($50,000, then $62,500).
 *
 * Strategy A pays $10,000 of tax in year 1 and $0 in year 2, and ends with $200,000 of Roth money.
 * Strategy B pays $0 in year 1. Its kept $10,000 grows 25% to $12,500, and it pays $12,000 of
 * tax in year 2, so it ends with $200,500. Summed tax: A $10,000, B $12,000, so the old rule
 * picked A. Value: A 50,000 + 50,000 + 200,000 / 1.25 = $260,000; B 50,000 + 50,000 +
 * 200,500 / 1.25 = $260,400. B leaves $400 more.
 */
import { describe, expect, it } from "vitest";
import {
  afterTaxValueByYear,
  mostValuable,
} from "@/lib/pure/retirement/after-tax-value";
import { cents } from "../../fixtures/answer-key";

/** One retirement year with spending and, at its end, only Roth money. */
function year(spending: number, priceLevel: number, roth: number) {
  return {
    spending,
    irmaaInSpending: 0,
    priceLevel,
    balanceByTaxType: {
      preTax: 0,
      taxFree: roth,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    },
  };
}

/** A strategy's value at its last year, from its year rows. */
const valueOf = (rows: ReturnType<typeof year>[]) =>
  afterTaxValueByYear(rows).at(-1)!;

const A = {
  label: "A",
  tax: 10_000,
  afterTaxValue: valueOf([
    year(50_000, 1, 210_000),
    year(62_500, 1.25, 200_000),
  ]),
};
const B = {
  label: "B",
  tax: 12_000,
  afterTaxValue: valueOf([
    year(50_000, 1, 220_000),
    year(62_500, 1.25, 200_500),
  ]),
};

describe("Withdrawal strategy value (answer key)", () => {
  it("ret/WS1 [WDR-21] values A at 260,000 and B at 260,400 in today's dollars", () => {
    cents(A.afterTaxValue, 260_000);
    cents(B.afterTaxValue, 260_400);
  });

  it("ret/WS2 [WDR-21] picks B, which pays more summed tax but leaves 400 more value", () => {
    expect(A.tax).toBeLessThan(B.tax);
    expect(mostValuable([A, B], () => false)?.label).toBe("B");
  });

  it("ret/WS3 [WDR-21] keeps the current strategy when it is within 50 of the best", () => {
    const current = { label: "current", afterTaxValue: 260_360 };
    expect(mostValuable([current, A, B], (s) => s === current)?.label).toBe(
      "current",
    );
  });

  it("ret/WS4 [WDR-21] moves off the current strategy when the best leaves over 50 more", () => {
    const current = { label: "current", afterTaxValue: 260_349 };
    expect(mostValuable([current, A, B], (s) => s === current)?.label).toBe(
      "B",
    );
  });
});
