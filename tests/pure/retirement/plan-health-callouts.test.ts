import { describe, it, expect } from "vitest";
import {
  planHealthCallouts,
  type PlanHealthInput,
} from "@/lib/pure/retirement/plan-health-callouts";

/** A plan that raises nothing: no order, no stock share, 30 years, running Guyton-Klinger. */
const quiet: PlanHealthInput = {
  accumulationOrder: [],
  currentAge: 40,
  currentStockAllocationPercent: null,
  growthAboveShipped: null,
  growingPay: [],
  inflationRate: 0.03,
  retirementHorizonYears: 30,
  hasBudgetLink: false,
  hasSocialSecurity: false,
  runningStrategy: "guyton_klinger",
};

describe("planHealthCallouts", () => {
  it("raises nothing for a quiet plan", () => {
    expect(planHealthCallouts(quiet)).toEqual([]);
  });

  it("flags growth and low inflation for a household with no stored raise", () => {
    const callouts = planHealthCallouts({
      ...quiet,
      growthAboveShipped: {
        age: 51,
        rate: 0.07,
        shipped: 0.069,
        sourceName: "A Published Table",
      },
      inflationRate: 0.02,
    });
    expect(callouts.map((c) => [c.kind, c.severity])).toEqual([
      ["assumptions", "warn"],
      ["assumptions", "warn"],
    ]);
    expect(callouts[0]?.message).toMatch(/fixed growth rate at age 51/);
    expect(callouts[1]?.message).toMatch(/inflation assumption \(2\.0%\)/);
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

  // A 30-year horizon gets Guyton-Klinger as its starting point.
  it.each([
    ["fixed", true],
    ["guyton_klinger", false],
  ] as const)("running %s, a starting point: %s", (running, shown) => {
    const callouts = planHealthCallouts({ ...quiet, runningStrategy: running });
    expect(callouts.some((c) => c.kind === "startingPoint")).toBe(shown);
  });

  it("orders the card's kinds, each key once", () => {
    const callouts = planHealthCallouts({
      ...quiet,
      accumulationOrder: ["401k", "brokerage", "hsa"],
      currentStockAllocationPercent: 10,
      inflationRate: 0.02,
      runningStrategy: "fixed",
    });
    const kinds = [...new Set(callouts.map((c) => c.kind))];
    expect(kinds).toEqual([
      "contributionOrder",
      "glidePath",
      "assumptions",
      "startingPoint",
    ]);
    const keys = callouts.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
