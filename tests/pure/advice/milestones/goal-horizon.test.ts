/** Brokerage goals by how soon they're due (goalHorizon). Invented goals. */
import { describe, it, expect } from "vitest";
import { goalHorizon } from "@/lib/pure/advice/milestones/goal-horizon";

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
    });
  });

  it("a goal due this year is ahead, not past", () => {
    const r = goalHorizon({
      asOfYear: 2026,
      brokerageGoals: [{ name: "Car", targetYear: 2026 }],
    });
    expect(r).toMatchObject({ status: "behind", note: null });
  });
});
