import { describe, it, expect } from "vitest";
import { byId, run } from "./milestones-helpers";

describe("investing (Bogleheads)", () => {
  const holdingsInput = (
    classes: { name: string; share: number; targetShare: number | null }[],
    extra: { knownValue?: number; unlinkedValue?: number } = {},
  ) => ({
    coverage: 0.95,
    knownValue: extra.knownValue ?? 100_000,
    unlinkedValue: extra.unlinkedValue ?? 0,
    unlinkedAccountsValue: 0,
    classes,
    expenseRatio: 0.0005,
    costCoverage: 0.9,
    funds: [],
  });
  const holdings = (
    classes: { name: string; share: number; targetShare: number | null }[],
    extra: { knownValue?: number; unlinkedValue?: number } = {},
  ) => run({ holdings: holdingsInput(classes, extra) });

  it("5/25 bands: 5 points absolute or 25% of the target", () => {
    const inBand = holdings([
      { name: "US stocks", share: 0.62, targetShare: 0.6 },
      { name: "Bonds", share: 0.38, targetShare: 0.4 },
    ]);
    expect(byId(inBand, "rebalance").status).toBe("reached");
    // Bonds 5 pts under a 15% target (> 25% of it); Cash 3 pts over 10%.
    const off = holdings([
      { name: "US stocks", share: 0.77, targetShare: 0.75 },
      { name: "Bonds", share: 0.1, targetShare: 0.15 },
      { name: "Cash", share: 0.13, targetShare: 0.1 },
    ]);
    const r = byId(off, "rebalance");
    expect(r.status).toBe("behind");
    expect(r.headline).toBe(
      "2 asset classes outside the rebalancing band: Bonds 5.0 pts under target · Cash 3.0 pts over target",
    );
  });

  it("says what to move, in this household's dollars", () => {
    // A $1M household, 10 pts heavy in stocks, short on two bond classes.
    const r = byId(
      holdings(
        [
          { name: "Stocks", share: 0.7, targetShare: 0.6 },
          { name: "Bonds", share: 0.24, targetShare: 0.3 },
          { name: "TIPS", share: 0.06, targetShare: 0.1 },
        ],
        { knownValue: 1_000_000 },
      ),
      "rebalance",
    );
    expect(r.nextStep).toBe(
      "Rebalance about $100k: sell Stocks; buy $60k Bonds and $40k TIPS",
    );
    expect(r.impact?.amount).toBeCloseTo(100_000, 2);
    // The same mix in a $50k household scales with it.
    const small = byId(
      holdings(
        [
          { name: "Stocks", share: 0.7, targetShare: 0.6 },
          { name: "Bonds", share: 0.3, targetShare: 0.4 },
        ],
        { knownValue: 50_000 },
      ),
      "rebalance",
    );
    expect(small.nextStep).toBe(
      "Rebalance about $5k: sell Stocks; buy $5k Bonds",
    );
  });

  it("once triggered, every class goes back to its target", () => {
    // Stocks trip the band; TIPS (4% target, 4 pts under) and Cash don't on
    // their own, but the rebalance brings them back too. Tiny gaps are left.
    const r = byId(
      holdings(
        [
          { name: "Stocks", share: 0.7, targetShare: 0.6 },
          { name: "Bonds", share: 0.244, targetShare: 0.3 },
          { name: "TIPS", share: 0, targetShare: 0.04 },
          { name: "Cash", share: 0.056, targetShare: 0.058 },
        ],
        { knownValue: 1_000_000 },
      ),
      "rebalance",
    );
    expect(r.headline).toBe(
      "2 asset classes outside the rebalancing band: Stocks 10.0 pts over target · Bonds 5.6 pts under target",
    );
    expect(r.nextStep).toBe(
      "Rebalance about $100k: sell Stocks; buy $56k Bonds and $40k TIPS",
    );
  });

  it("one amount for the move: buys larger than sells set it, and it matches the impact", () => {
    // Cash under the minimum move is left out of the sells: sells $96k,
    // buys $100k.
    const r = byId(
      holdings(
        [
          { name: "Stocks", share: 0.696, targetShare: 0.6 },
          { name: "Bonds", share: 0.2, targetShare: 0.3 },
          { name: "Cash", share: 0.104, targetShare: 0.1 },
        ],
        { knownValue: 1_000_000 },
      ),
      "rebalance",
    );
    expect(r.nextStep).toBe(
      "Rebalance about $100k: sell Stocks; buy $100k Bonds",
    );
    expect(r.impact?.amount).toBeCloseTo(100_000, 2);
  });

  it("lists several classes as a sentence", () => {
    const r = byId(
      holdings(
        [
          { name: "A", share: 0.7, targetShare: 0.6 },
          { name: "B", share: 0.13, targetShare: 0.12 },
          { name: "C", share: 0.03, targetShare: 0.02 },
          { name: "D", share: 0.07, targetShare: 0.13 },
          { name: "E", share: 0.04, targetShare: 0.07 },
          { name: "F", share: 0.03, targetShare: 0.06 },
        ],
        { knownValue: 1_000_000 },
      ),
      "rebalance",
    );
    expect(r.nextStep).toBe(
      "Rebalance about $120k: sell A, B and C; buy $60k D, $30k E and $30k F",
    );
  });

  it("a small target is judged on the 5-point band alone", () => {
    // 0.4 pts over a 1.4% cash target is >25% of it, but under 5 points.
    const r = byId(
      holdings([
        { name: "Stocks", share: 0.6, targetShare: 0.6 },
        { name: "Bonds", share: 0.386, targetShare: 0.386 },
        { name: "Cash", share: 0.018, targetShare: 0.014 },
      ]),
      "rebalance",
    );
    expect(r.status).toBe("reached");
  });

  it("says when holdings aren't linked to an asset class", () => {
    const r = byId(
      holdings([{ name: "Stocks", share: 0.6, targetShare: 0.6 }], {
        unlinkedValue: 16_000,
      }),
      "rebalance",
    );
    expect(r.note).toBe(
      "$16,000.00 of holdings aren't linked to an asset class and aren't counted — link them on Benchmarks",
    );
  });

  it("low cost at or under 0.20%", () => {
    expect(byId(holdings([]), "lowCost").status).toBe("reached");
    const pricey = run({
      holdings: { ...holdingsInput([]), expenseRatio: 0.006 },
    });
    expect(byId(pricey, "lowCost").status).toBe("behind");
  });

  it("needs enough linked holdings", () => {
    const thin = run({
      holdings: {
        ...holdingsInput([{ name: "US", share: 1, targetShare: 0.6 }]),
        coverage: 0.5,
        costCoverage: 0.5,
      },
    });
    expect(byId(thin, "rebalance").status).toBe("unknown");
    expect(byId(thin, "lowCost").status).toBe("unknown");
    expect(byId(run(), "rebalance").status).toBe("unknown");
  });
});
