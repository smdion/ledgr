/** The three Relocation shapes the owner decided Ledgr refuses: a move after retirement, a purchase
 *  dated before the move, and a purchase loan with no term. */
import { describe, expect, it } from "vitest";
import { relocationRefusal } from "@/lib/pure/retirement/relocation-refusal";
import type { RelocationLargePurchase } from "@/lib/pure/retirement/relocation.types";

const plan = { yearZero: 2026, withdrawalsStartYear: 2050 };
const retired = { yearZero: 2026, withdrawalsStartYear: 2020 };
const car: RelocationLargePurchase = {
  name: "Car",
  purchasePrice: 30_000,
  downPaymentPercent: 0.2,
  loanRate: 0.06,
  loanTermYears: 5,
  purchaseYear: 2030,
};
const refusal = (
  moveYear: number | null,
  largePurchases: RelocationLargePurchase[] = [],
  at: Parameters<typeof relocationRefusal>[1] = plan,
) => relocationRefusal({ moveYear, largePurchases }, at);

describe("relocationRefusal", () => {
  it("refuses a move from the first retirement year on, and names the last year it takes", () => {
    expect(refusal(2049)).toBeNull();
    expect(refusal(2050)).toEqual({
      kind: "move-after-retirement",
      moveYear: 2050,
      retirementYear: 2050,
      latestYear: 2049,
    });
  });

  it("a household already retired can move now or in a later year", () => {
    expect(refusal(2026, [], retired)).toBeNull();
    expect(refusal(2028, [], retired)).toBeNull();
    // Retiring next year is still working: this year is the last one it takes.
    const lastYear = { yearZero: 2026, withdrawalsStartYear: 2027 };
    expect(refusal(2026, [], lastYear)).toBeNull();
    expect(refusal(2028, [], lastYear)).toMatchObject({ latestYear: 2026 });
  });

  it("with no Retirement Profile there is no retirement year to pass", () => {
    expect(
      refusal(2090, [], { yearZero: 2026, withdrawalsStartYear: null }),
    ).toBeNull();
  });

  it("refuses a purchase dated before the planned move year", () => {
    expect(refusal(2030, [car])).toBeNull();
    expect(refusal(2031, [car])).toEqual({
      kind: "purchase-before-move",
      name: "Car",
      year: 2030,
      moveYear: 2031,
    });
    // With no planned year there is no move to be before.
    expect(refusal(null, [car])).toBeNull();
  });

  it.each([undefined, 0, -1, 0.4])(
    "refuses a purchase loan with a term of %s",
    (loanTermYears) => {
      expect(refusal(null, [{ ...car, loanTermYears }])).toEqual({
        kind: "purchase-loan-no-term",
        name: "Car",
        year: 2030,
      });
    },
  );

  it("a cash purchase needs no term", () => {
    const cash = { name: "Car", purchasePrice: 30_000, purchaseYear: 2030 };
    expect(refusal(null, [cash])).toBeNull();
    expect(refusal(null, [{ ...cash, downPaymentPercent: 1 }])).toBeNull();
  });
});
