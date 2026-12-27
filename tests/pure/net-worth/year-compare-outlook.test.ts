/** Compare Years' retirement outlook: a target or a verdict no record holds is missing, never
 *  today's; and only the milestones dated between the two years count. */
import { describe, expect, it } from "vitest";
import {
  closedVerdict,
  fiRows,
  milestonesReached,
  type OutlookYear,
} from "@/lib/pure/net-worth/year-compare-outlook";

const THIS_YEAR = 2026;
const YEAR: OutlookYear = {
  year: 2025,
  fiTarget: 1_000_000,
  fiProgress: 0.4,
  fiTargetNotRecorded: false,
};
const compare = (earlier: OutlookYear | null, later: OutlookYear) =>
  fiRows({ earlier, later }, THIS_YEAR);

describe("fiRows", () => {
  it("compares two recorded years' targets and progress", () => {
    const { rows } = compare(
      { ...YEAR, year: 2024, fiTarget: 800_000, fiProgress: 0.25 },
      YEAR,
    );
    expect(rows).toMatchObject([
      { name: "fiTarget", change: 200_000, changePercent: 0.25 },
      { name: "fiProgress", unit: "rate", earlier: 0.25, later: 0.4 },
    ]);
    expect(rows[1]!.change).toBeCloseTo(0.15, 12);
  });

  it.each([
    ["closed before targets were recorded", { fiTargetNotRecorded: true }],
    ["ended and not closed", { notClosed: true }],
    ["closed with no budget", { fiTarget: 0, fiProgress: 0 }],
  ] as const)("shows no target for a year %s", (_, year) => {
    const { rows, states } = compare({ ...YEAR, ...year }, YEAR);
    for (const row of rows)
      expect(row).toMatchObject({
        earlier: null,
        change: null,
        noFigure: { earlier: false, later: false },
      });
    expect(states.earlier).toBe("notRecorded");
  });

  it("tells a covered budget and a missing one from a target that wasn't recorded", () => {
    const { rows, states } = compare(
      { ...YEAR, fiTarget: null, fiProgress: null },
      { ...YEAR, year: THIS_YEAR, fiTarget: 0, fiProgress: 0 },
    );
    expect(states).toEqual({ earlier: "covered", later: "noBudget" });
    expect(rows[0]).toMatchObject({
      earlier: null,
      later: null,
      noFigure: { earlier: true, later: true },
    });
  });

  it("has nothing for a year with no record", () => {
    const { rows, states } = compare(null, YEAR);
    expect(states.earlier).toBeNull();
    expect(rows[0]).toMatchObject({ earlier: null, change: null });
  });
});

describe("milestonesReached", () => {
  const goals = [
    {
      id: "lake",
      label: "Lake fund",
      metric: "liquid" as const,
      target: 50_000,
      todaysDollars: false,
      setYear: 2024,
    },
  ];
  const balances = (year: number, total: number) => ({
    year,
    netWorthMarket: total,
    portfolioTotal: total - 5_000,
    cash: 5_000,
  });
  const HISTORY = [
    balances(2023, 20_000),
    balances(2024, 60_000),
    balances(2025, 100_000),
    balances(2026, 1_000_000),
  ];
  const reached = (days: Record<string, string>, history = HISTORY) =>
    milestonesReached(history, { since: "2025-02-01", reached: days }, goals, {
      earlier: 2024,
      later: 2026,
    });

  it("dates a balance milestone by the year end that met it, whatever day it was seen", () => {
    expect(reached({ first100k: "2026-01-03" })).toEqual([
      { year: 2025, title: "Your first $100k" },
      { year: 2026, title: "Two Comma Club" },
      { year: 2026, title: "Liquid millionaire" },
    ]);
  });

  it("leaves out one the earlier year already met", () => {
    expect(reached({}, [balances(2024, 2_000_000), HISTORY[3]!])).toEqual([]);
  });

  it("dates any other one by its recorded day or year, a household's own goal included", () => {
    expect(
      reached(
        {
          "custom:lake": "2025",
          lowCost: "2026-01-02",
          rebalance: "2024-12-31",
          emergencyFund: "2027-01-01",
        },
        [],
      ),
    ).toEqual([
      { year: 2025, title: "Lake fund" },
      { year: 2026, title: "Low cost" },
    ]);
  });

  it("leaves out one with no date, a deleted goal, FI in a past year judged on today's target, and one judged on contributions", () => {
    expect(
      reached(
        {
          fi: "2025",
          savingsRate: "",
          "custom:gone": "2025-06-01",
          investmentsSaveHarder: "2025-06-01",
        },
        [],
      ),
    ).toEqual([]);
  });

  it("has only the balances' ones before any recording", () => {
    const years = { earlier: 2024, later: 2025 };
    expect(milestonesReached(HISTORY, null, goals, years)).toEqual([
      { year: 2025, title: "Your first $100k" },
    ]);
  });
});

describe("closedVerdict", () => {
  const verdict = {
    status: "recorded",
    kind: "needsAttention",
    leads: "simulated",
    notes: [],
    projection: {
      firstYear: 2025,
      endYear: 2060,
      holds: false,
      failure: { year: 2051, reason: "depleted" },
    },
    simulation: {
      successRate: 0.71,
      bar: 0.9,
      ranAt: null,
      preset: null,
      failure: null,
    },
  };

  it("reads the verdict and what it weighed", () => {
    expect(closedVerdict({ verdict })).toEqual({
      kind: "needsAttention",
      failure: { year: 2051, reason: "depleted" },
      simulation: { successRate: 0.71, bar: 0.9 },
    });
  });

  it("reads a Simulation that hadn't run", () => {
    expect(
      closedVerdict({
        verdict: {
          ...verdict,
          kind: "waitsForSimulation",
          projection: { ...verdict.projection, holds: true, failure: null },
          simulation: { absent: "notRun" },
        },
      }),
    ).toEqual({ kind: "waitsForSimulation", failure: null, simulation: null });
  });

  it("is null when the close recorded none", () => {
    const none = { verdict: { status: "notRecorded", reason: "failed" } };
    expect(closedVerdict(none)).toBeNull();
  });

  it.each([{}, { verdict: { ...verdict, kind: "a later version's" } }])(
    "says so for a record it can't read",
    (record) => {
      expect(closedVerdict(record)).toBe("unreadable");
    },
  );
});
