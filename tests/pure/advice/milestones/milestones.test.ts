import { describe, it, expect } from "vitest";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import {
  milestoneTimeline,
  sinceLastYear,
  sortMilestones,
} from "@/lib/pure/advice/milestones/milestone-summaries";
import { makeInput, makeYear } from "../../../fixtures/milestones";
import { run } from "./milestones-helpers";

describe("summaries", () => {
  it("timeline lists reached milestones in date order", () => {
    const timeline = milestoneTimeline(run());
    expect(timeline.length).toBeGreaterThan(0);
    const years = timeline.map((t) => t.year);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
  });

  it("sorts every milestone but the FOO steps into open, reached and no data, closest first", () => {
    const results = run();
    const { open, reached, noData } = sortMilestones(results);
    expect(
      [...open, ...reached, ...noData].map((r) => r.id).toSorted(),
    ).toEqual(
      results
        .filter((r) => r.group !== "foo")
        .map((r) => r.id)
        .toSorted(),
    );
    const stillToGo = open.flatMap((r) =>
      r.progress !== null && r.progress < 1 ? [r.progress] : [],
    );
    expect(stillToGo.length).toBeGreaterThan(1);
    expect(stillToGo).toEqual(stillToGo.toSorted((a, b) => b - a));
    expect(reached.every((r) => r.status === "reached")).toBe(true);
    expect(noData.every((r) => r.status === "unknown")).toBe(true);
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
