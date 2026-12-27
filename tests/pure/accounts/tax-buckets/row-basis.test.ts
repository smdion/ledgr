/** A snapshot row's share of its performance account's cost basis. */
import { describe, expect, it } from "vitest";
import { rowBasisOf } from "@/lib/pure/accounts/tax-buckets/row-basis";

const row = (
  category: "brokerage" | "ira",
  amount: number,
  performanceAccountId: number | null = 7,
) => ({ row: { performanceAccountId, amount }, category });
const brokerage = (costBasis: string | null, isActive = true) => ({
  id: 7,
  isActive,
  accountType: "brokerage",
  costBasis,
});

describe("rowBasisOf", () => {
  it("shares the account's basis by amount over its rows", () => {
    const rows = [row("brokerage", 3000), row("brokerage", 1000)];
    const basis = rowBasisOf(rows, [brokerage("2000")]);
    expect(rows.map(basis)).toEqual([1500, 500]);
  });

  it("gives a row whose own category keeps no basis none of it", () => {
    const rows = [row("brokerage", 3000), row("ira", 1000)];
    const basis = rowBasisOf(rows, [brokerage("2000")]);
    expect(rows.map(basis)).toEqual([1500, null]);
  });

  it("knows no basis with no account, an inactive one, or none entered", () => {
    const unlinked = row("brokerage", 1000, null);
    expect(rowBasisOf([unlinked], [brokerage("2000")])(unlinked)).toBeNull();
    const linked = row("brokerage", 1000);
    expect(rowBasisOf([linked], [brokerage("2000", false)])(linked)).toBeNull();
    expect(rowBasisOf([linked], [brokerage(null)])(linked)).toBeNull();
  });

  // $17,000 of purchases on record, $2,550 of it the discount: $14,450 paid.
  // Shares that cost $8,500 were worth 8,500 × 17,000 ÷ 14,450 = $10,000.
  it("raises a stock plan's price paid to market value at purchase", () => {
    const purchases = { marketValue: 17_000, discount: 2_550 };
    const rows = [row("brokerage", 9000), row("brokerage", 3000)];
    const basis = rowBasisOf(rows, [{ ...brokerage("8500"), purchases }]);
    expect(rows.map(basis)).toEqual([7500, 2500]);
  });

  it("keeps the price paid with no discount on record, or nothing paid", () => {
    const own = row("brokerage", 9000);
    const basisWith = (marketValue: number, discount: number, paid = "8500") =>
      rowBasisOf(
        [own],
        [{ ...brokerage(paid), purchases: { marketValue, discount } }],
      )(own);
    expect(basisWith(17_000, 2_550, "0")).toBe(0);
    expect(basisWith(17_000, 0)).toBe(8500);
    expect(basisWith(0, 0)).toBe(8500);
    expect(basisWith(1000, 1000)).toBe(8500);
  });

  it("is a known $0 when the account's rows hold no money", () => {
    const empty = row("brokerage", 0);
    expect(rowBasisOf([empty], [brokerage("2000")])(empty)).toBe(0);
  });
});
