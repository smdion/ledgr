/**
 * Answer key: a Roth conversion is judged by the after-tax value it leaves, in today's dollars.
 * Worked by hand from the conversion rule (IRC § 408A(d)(3): a conversion only moves the date the
 * tax is paid), on a fictional household. $100,000 of Traditional money grows 7% a year for 20
 * years: 100,000 × 1.07^20 = $386,968.45. The terminal frame: Traditional money at 22%, a
 * brokerage's gain at 15%, Roth and HSA money whole (medical use is assumed, § 223(f)(1)), every
 * figure divided by the year's price level.
 */
import { describe, expect, it } from "vitest";
import { afterTaxValueByYear } from "@/lib/pure/retirement/after-tax-value";
import { firstBreakEvenYear } from "@/lib/pure/retirement/conversion-break-even";
import { cents } from "../../fixtures/answer-key";

const GROWN = 386_968.45;

/** A run's value at its last year. */
const afterTaxValue = (rows: Parameters<typeof afterTaxValueByYear>[0]) =>
  afterTaxValueByYear(rows).at(-1)!;

/** One end-of-plan row with no spending. */
function endRow(
  buckets: Partial<{
    preTax: number;
    taxFree: number;
    hsa: number;
    afterTax: number;
    afterTaxBasis: number;
  }>,
  priceLevel = 1,
) {
  return {
    spending: 0,
    irmaaInSpending: 0,
    priceLevel,
    balanceByTaxType: {
      preTax: 0,
      taxFree: 0,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
      ...buckets,
    },
  };
}

describe("Roth conversion value (answer key)", () => {
  it("ret/RC1 [RET-12] converting at 22% now against 22% later leaves the same value: 386,968.45 each", () => {
    // Convert: the $22,000 tax comes from a brokerage, so nothing is left there.
    const convert = afterTaxValue([endRow({ taxFree: GROWN })]);
    // Keep: the brokerage's $22,000 grows to $85,133.06 (its basis, so no gain tax).
    const keep = afterTaxValue([
      endRow({ preTax: GROWN, afterTax: 85_133.06, afterTaxBasis: 85_133.06 }),
    ]);
    cents(convert, 386_968.45);
    cents(keep, 386_968.45, 0.01);
  });

  it("ret/RC2 [RET-12] converting at 24% now against 22% later leaves 7,739.37 less", () => {
    const convert = afterTaxValue([endRow({ taxFree: GROWN })]);
    // Keep: the $24,000 the conversion would cost grows to $92,872.43.
    const keep = afterTaxValue([
      endRow({ preTax: GROWN, afterTax: 92_872.43, afterTaxBasis: 92_872.43 }),
    ]);
    cents(keep - convert, 7_739.37, 0.01);
  });

  it("ret/RC3 [RET-12] the value is in today's dollars: 386,968.45 after 20 years of 3% inflation is 214,255.05", () => {
    cents(
      afterTaxValue([endRow({ taxFree: GROWN }, 1.03 ** 20)]),
      214_255.05,
      0.01,
    );
  });

  it("ret/RC4 [RET-12] a brokerage loses 15% of its gain and an HSA nothing: 91,000 and 10,000", () => {
    cents(
      afterTaxValue([endRow({ afterTax: 100_000, afterTaxBasis: 40_000 })]),
      91_000,
    );
    cents(afterTaxValue([endRow({ hsa: 10_000 })]), 10_000);
  });

  it("ret/RC5 [RET-12] each year's spending counts in today's dollars: 50,000 and 51,500 at 3% are 100,000", () => {
    const rows = [
      { ...endRow({}), spending: 50_000 },
      { ...endRow({}, 1.03), spending: 51_500 },
    ];
    cents(afterTaxValue(rows), 100_000);
  });

  it("ret/RC8 [RET-12] an IRMAA surcharge paid inside the budget is a cost, not spending: 50,000 with 2,000 of it is 48,000", () => {
    cents(
      afterTaxValue([
        { ...endRow({}), spending: 50_000, irmaaInSpending: 2_000 },
      ]),
      48_000,
    );
  });

  it("ret/RC6 [RET-13] a conversion that leaves the same value never breaks even", () => {
    expect(
      firstBreakEvenYear([
        { year: 2046, valueWith: 386_968.45, valueWithout: 386_968.45 },
      ]),
    ).toBeNull();
  });

  it("ret/RC7 [RET-13] the break-even is the first year the conversion's value passes the other's: 2031", () => {
    expect(
      firstBreakEvenYear([
        { year: 2030, valueWith: 480_000, valueWithout: 500_000 },
        { year: 2031, valueWith: 505_000, valueWithout: 501_000 },
        { year: 2032, valueWith: 520_000, valueWithout: 502_000 },
      ]),
    ).toBe(2031);
  });
});
