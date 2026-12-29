/**
 * Answer key, WDR-19: the strategy comparison's summary figures, and the
 * advisor's levers.
 *
 * The rules, and where they come from:
 * - A figure is shown in today's dollars at its own date's prices: a flow at
 *   its year's, a balance at its year's close (CALCULATIONS SIM-24). So each
 *   year is deflated before an average, a smallest or a largest is taken.
 * - The advisor ranks levers by Investment Survival's gain, then by the "vs
 *   budget" gain. A "vs budget" gain keeps a lever only while the lever's run
 *   clears the one Simulation bar, 90% (RULES § How Ledgr calculates 12). A gain
 *   counts when it is more than 2 points, and 3 levers show at most. Two
 *   kept levers with the same survival gain rank by their "vs budget" gain,
 *   whatever their run's rate (CALCULATIONS WDR-19).
 *
 * Every figure is invented, and every expected value is worked by hand.
 */
import { describe, expect, it } from "vitest";
import { strategySummary } from "@/lib/pure/retirement/strategy-summary";
import { rankStrategyLevers } from "@/lib/pure/retirement/strategy-levers";
import { cents } from "../../fixtures/answer-key";

/** Prices by year, today's = 1; a balance at 2032's close is at 2.0. */
const PRICES: Record<number, number> = { 2030: 1, 2031: 1.25, 2032: 1.6 };
const toDisplay = (value: number, year: number, at?: "end") =>
  value / (at === "end" ? 2 : PRICES[year]!);

describe("answer key: the strategy comparison (WDR-19)", () => {
  // Withdrawals 40,000, 50,000, 48,000 are 40,000, 40,000 and 30,000 in
  // today's dollars: first 40,000, average 110,000 ÷ 3 = 36,666.67, least
  // 30,000, most 40,000 (not 2031's nominal 50,000). Spending 60,000,
  // 62,500, 64,000 are 60,000, 50,000, 40,000: average 50,000. The last
  // year's closing 900,000 ÷ 2.0 = 450,000 is the legacy.
  it("retirement/WDR19-summary [WDR-19] each year is put in today's dollars before the average, least and most", () => {
    const summary = strategySummary(
      [
        {
          year: 2030,
          yearlyWithdrawal: 40_000,
          yearlySpending: 60_000,
          retirementBalance: 1_000_000,
        },
        {
          year: 2031,
          yearlyWithdrawal: 50_000,
          yearlySpending: 62_500,
          retirementBalance: 950_000,
        },
        {
          year: 2032,
          yearlyWithdrawal: 48_000,
          yearlySpending: 64_000,
          retirementBalance: 900_000,
        },
      ],
      toDisplay,
    );
    cents(summary, {
      year1Withdrawal: 40_000,
      avgWithdrawal: 36_666.67,
      minWithdrawal: 30_000,
      maxWithdrawal: 40_000,
      year1Spending: 60_000,
      avgSpending: 50_000,
      legacy: 450_000,
    });
  });

  // Kept: a (+5 survival), b (+1 survival, +4 vs budget at 92%), e (+5
  // survival, +3 vs budget) and f (+3 survival). Dropped: c (its +10 vs
  // budget runs at 88%, under the bar) and g (+1 and +1, neither more than
  // 2 points). By survival: e and a tie at +5, e first on vs budget; then f
  // (+3), then b (+1). The top 3: e, a, f.
  it("retirement/WDR19-levers [WDR-19] levers rank by survival, then vs budget, which counts only at 90% or more; 3 at most", () => {
    const lever = (
      id: string,
      successRate: number,
      successDelta: number,
      stabilityDelta: number,
    ) => ({ id, successRate, successDelta, stabilityDelta });
    const ranked = rankStrategyLevers([
      lever("a", 0.85, 0.05, 0),
      lever("b", 0.92, 0.01, 0.04),
      lever("c", 0.88, 0.01, 0.1),
      lever("e", 0.93, 0.05, 0.03),
      lever("f", 0.91, 0.03, 0),
      lever("g", 0.95, 0.01, 0.01),
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["e", "a", "f"]);
  });

  // b is kept on its vs budget gain at 92%; c stays out at 88%. h, at
  // exactly 90%, clears the bar. b's +1 survival ranks it above h's 0.
  it("retirement/WDR19-bar [WDR-19] a vs budget gain counts at 90% and over, never under", () => {
    const ranked = rankStrategyLevers([
      { id: "b", successRate: 0.92, successDelta: 0.01, stabilityDelta: 0.04 },
      { id: "c", successRate: 0.88, successDelta: 0.01, stabilityDelta: 0.1 },
      { id: "h", successRate: 0.9, successDelta: 0, stabilityDelta: 0.05 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["b", "h"]);
  });

  // d gains exactly 2 points of survival and of vs budget at 95%: neither is
  // more than 2 points, so it is dropped. k's 2.5 points are kept.
  it("retirement/WDR19-two-points [WDR-19] a gain of exactly 2 points is not enough; 2.5 points is", () => {
    const ranked = rankStrategyLevers([
      { id: "d", successRate: 0.95, successDelta: 0.02, stabilityDelta: 0.02 },
      { id: "k", successRate: 0.8, successDelta: 0.025, stabilityDelta: 0 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["k"]);
  });

  // x and y both gain 5 points of survival, so both are kept. The tie goes
  // to the larger vs budget gain: x's +4 at 85% beats y's +1 at 95%.
  it("retirement/WDR19-tie [WDR-19] a survival tie ranks by vs budget, under 90% too", () => {
    const ranked = rankStrategyLevers([
      { id: "y", successRate: 0.95, successDelta: 0.05, stabilityDelta: 0.01 },
      { id: "x", successRate: 0.85, successDelta: 0.05, stabilityDelta: 0.04 },
    ]);
    expect(ranked.map((r) => r.id)).toEqual(["x", "y"]);
  });
});
