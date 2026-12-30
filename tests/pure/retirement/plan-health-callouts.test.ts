import { describe, it, expect } from "vitest";
import {
  planHealthCallouts,
  type PlanHealthInput,
} from "@/lib/pure/retirement/plan-health-callouts";

/** A plan that raises nothing: no order and no stock share. */
const quiet: PlanHealthInput = {
  accumulationOrder: [],
  currentAge: 40,
  currentStockAllocationPercent: null,
  growingPay: [],
  inflationRate: 0.03,
};

describe("planHealthCallouts", () => {
  it("raises nothing for a quiet plan", () => {
    expect(planHealthCallouts(quiet)).toEqual([]);
  });

  it("flags low inflation for a household with no stored raise", () => {
    const callouts = planHealthCallouts({ ...quiet, inflationRate: 0.02 });
    expect(callouts.map((c) => [c.kind, c.severity])).toEqual([
      ["assumptions", "warn"],
    ]);
    expect(callouts[0]?.message).toMatch(/inflation assumption \(2\.0%\)/);
  });

  it("flags the raise of the person it belongs to, not the household person's", () => {
    const callouts = planHealthCallouts({
      ...quiet,
      growingPay: [
        { name: "Alex", rate: 0.03 },
        { name: "Sam", rate: 0.06 },
      ],
    });
    expect(callouts.map((c) => c.message)).toEqual([
      expect.stringMatching(
        /Sam's salary growth of 6\.00% a year is 2\.91% a year/,
      ),
    ]);
  });

  it("orders the card's kinds, each key once", () => {
    const callouts = planHealthCallouts({
      ...quiet,
      accumulationOrder: ["401k", "brokerage", "hsa"],
      currentStockAllocationPercent: 10,
      inflationRate: 0.02,
    });
    const kinds = [...new Set(callouts.map((c) => c.kind))];
    expect(kinds).toEqual(["contributionOrder", "glidePath", "assumptions"]);
    const keys = callouts.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
