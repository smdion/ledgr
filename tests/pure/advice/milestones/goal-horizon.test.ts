/** Brokerage goals by how soon they're due (goalHorizon). Invented goals. */
import { describe, it, expect } from "vitest";
import { goalHorizon } from "@/lib/pure/advice/milestones/goal-horizon";
import { hiddenAsNoData } from "@/lib/pure/advice/milestones/milestones.shared";

describe("goalHorizon", () => {
  it("names every goal past its year, and judges only the goals ahead", () => {
    const r = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [
        { name: "Boat", targetYear: 2020 },
        { name: "Deck", targetYear: 2024 },
        { name: "Roof", targetYear: 2030 },
      ],
    });
    expect(r).toMatchObject({
      status: "onTrack",
      note: "Boat (2020), Deck (2024) are past their year: update or close them",
    });
    const none = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [
        { name: "Boat", targetYear: 2020 },
        { name: "Deck", targetYear: 2024 },
      ],
    });
    expect(none).toMatchObject({
      status: "unknown",
      headline: "2 brokerage goals past their year",
      note: "Boat (2020), Deck (2024) are past their year: update or close them",
    });
    // "Hide not enough data" keeps it: it has something to say.
    expect(hiddenAsNoData(none)).toBe(false);
    expect(
      hiddenAsNoData(goalHorizon({ asOfYear: 2026, brokerageGoals: [] })),
    ).toBe(true);
  });

  it("a past goal holds the milestone at on track, never reached, and keeps its note", () => {
    const r = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [
        { name: "Boat", targetYear: 2020 },
        { name: "Cabin", targetYear: 2045 },
      ],
    });
    expect(r).toMatchObject({
      status: "onTrack",
      headline: "Every brokerage goal ahead is 5+ years out",
      note: "Boat (2020) is past its year: update or close it",
    });
    const due = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [
        { name: "Boat", targetYear: 2020 },
        { name: "Car", targetYear: 2027 },
      ],
    });
    expect(due.status).toBe("behind");
  });

  it("a goal due this year is ahead, not past", () => {
    const r = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [{ name: "Car", targetYear: 2026 }],
    });
    expect(r).toMatchObject({ status: "behind", note: null });
  });
});
