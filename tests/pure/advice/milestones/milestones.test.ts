import { describe, it, expect } from "vitest";
import {
  evaluateMilestones,
  milestoneTimeline,
  nextUpMilestones,
  sinceLastYear,
} from "@/lib/pure/advice/milestones/milestones";
import { makeInput, makeYear } from "../../../fixtures/milestones";
import { run } from "./milestones-helpers";

describe("summaries", () => {
  it("timeline lists reached milestones in date order", () => {
    const timeline = milestoneTimeline(run());
    expect(timeline.length).toBeGreaterThan(0);
    const years = timeline.map((t) => t.year);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
  });

  it("next up skips reached milestones and the FOO", () => {
    const next = nextUpMilestones(run());
    expect(next.length).toBe(2);
    for (const r of next) {
      expect(r.status).not.toBe("reached");
      expect(r.group).not.toBe("foo");
    }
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
