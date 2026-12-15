import { describe, it, expect } from "vitest";
import {
  REBALANCE_TEXT,
  outsideClasses,
  outsideRebalanceBand,
  rebalanceHeadline,
} from "@/lib/pure/investments/rebalance-words";

describe("outsideClasses", () => {
  it("lists the classes with a target outside the 5/25 band, with their gaps", () => {
    const found = outsideClasses([
      { name: "Stocks", share: 0.6, targetShare: 0.58 },
      { name: "Bonds", share: 0.25, targetShare: 0.3 },
      { name: "Gold", share: 0.1, targetShare: null },
    ]);
    expect(found).toHaveLength(0);
    const off = outsideClasses([
      { name: "Stocks", share: 0.7, targetShare: 0.6 },
      { name: "Gold", share: 0.1, targetShare: null },
    ]);
    expect(off).toHaveLength(1);
    expect(off[0]?.name).toBe("Stocks");
    expect(off[0]?.gap).toBeCloseTo(0.1);
    expect(outsideRebalanceBand(0.1, 0.1)).toBe(false);
  });
});

describe("rebalanceHeadline", () => {
  const outside = [
    { name: "Bonds", gap: 0.25 - 0.3 },
    { name: "Cash", gap: 0.08 - 0.05 },
  ];

  it("words the gaps in points, over or under", () => {
    expect(rebalanceHeadline(outside, REBALANCE_TEXT)).toBe(
      "2 asset classes outside the rebalancing band: Bonds 5.0 pts under target · Cash 3.0 pts over target",
    );
  });

  it("says a single class in the singular", () => {
    expect(rebalanceHeadline(outside.slice(0, 1), REBALANCE_TEXT)).toBe(
      "1 asset class outside the rebalancing band: Bonds 5.0 pts under target",
    );
  });

  it("hands each number and class to the surface in the order written", () => {
    const said: string[] = [];
    const say = (text: string, written: string) => {
      said.push(text);
      return written;
    };
    rebalanceHeadline(outside, {
      count: (n) => say(`count ${n}`, "N"),
      name: (name) => say(name, "C"),
      gap: (share) => say(`gap ${share.toFixed(2)}`, "G"),
    });
    expect(said).toEqual(["count 2", "Bonds", "gap -0.05", "Cash", "gap 0.03"]);
  });
});
