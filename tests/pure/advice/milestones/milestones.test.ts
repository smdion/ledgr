import { describe, it, expect } from "vitest";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import {
  datedWins,
  sinceLastYear,
  sortMilestones,
} from "@/lib/pure/advice/milestones/milestone-summaries";
import { makeInput, makeYear } from "../../../fixtures/milestones";
import { run } from "./milestones-helpers";

describe("summaries", () => {
  it("lists every dated win in date order, and opens a reached milestone from its first one", () => {
    const won = datedWins(run());
    expect(won.length).toBeGreaterThan(0);
    const years = won.map((win) => win.year);
    expect(years.toSorted((a, b) => a - b)).toEqual(years);
    const opening = won.filter((win) => win.opens).map((win) => win.result.id);
    expect(new Set(opening).size).toBe(opening.length);
    for (const win of won.filter((w) => opening.includes(w.result.id)))
      expect(win.result.status).toBe("reached");
  });

  it("says when a win is under its mark today", () => {
    const peak = makeYear({ year: 2025, isCurrent: false, liquid: 120_000 });
    const won = datedWins(run({ years: [peak, makeYear({ liquid: 90_000 })] }));
    const winOf = (id: string) => won.find((win) => win.result.id === id);
    expect(winOf("first100k")).toMatchObject({ year: 2025, isBelowNow: true });
    expect(winOf("zero")).toMatchObject({ year: 2025, isBelowNow: false });
  });

  it("puts every milestone but the FOO steps in one list", () => {
    const results = run();
    const { won, rules, onPace, open, noData, reachedCount } =
      sortMilestones(results);
    const opening = won.filter((win) => win.opens).map((win) => win.result);
    expect(
      [...opening, ...rules, ...onPace, ...open, ...noData]
        .map((r) => r.id)
        .toSorted(),
    ).toEqual(
      results
        .filter((r) => r.group !== "foo")
        .map((r) => r.id)
        .toSorted(),
    );
    expect(reachedCount).toBe(opening.length + rules.length);
    expect(noData.every((r) => r.status === "unknown")).toBe(true);
  });

  it("puts what is on pace soonest first, and what is open closest first", () => {
    const { onPace, open } = sortMilestones(run());
    const years = onPace.map((r) => r.expectedYear!);
    expect(years.length).toBeGreaterThan(1);
    expect(years).toEqual(years.toSorted((a, b) => a - b));
    const stillToGo = sortMilestones(run({ projection: null })).open.flatMap(
      (r) => (r.progress !== null && r.progress < 1 ? [r.progress] : []),
    );
    expect(stillToGo.length).toBeGreaterThan(1);
    expect(stillToGo).toEqual(stillToGo.toSorted((a, b) => b - a));
    expect(open.every((r) => !onPace.includes(r))).toBe(true);
  });

  it("keeps an amount with no projection open: it knows how far there is to go", () => {
    const { open, noData } = sortMilestones(run({ projection: null }));
    const isMillion = (r: { id: string }) => r.id === "liquidMillionaire";
    expect(open.find(isMillion)).toMatchObject({
      status: "unknown",
      headline: "$300,000 of $1,000,000",
    });
    expect(noData.some(isMillion)).toBe(false);
  });

  it("since last year compares the last finalized year with now", () => {
    expect(sinceLastYear(makeInput().years)).toEqual({
      fromYear: 2025,
      netWorth: [320_000, 400_000],
      liquidMultiple: [1.6, 2],
      wealthScore: [1.1, 1.2],
    });
    expect(sinceLastYear([makeYear()])).toBeNull();
  });

  it("returns nothing without history", () => {
    expect(evaluateMilestones(makeInput({ years: [] }))).toEqual([]);
  });
});
