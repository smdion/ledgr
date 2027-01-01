/** The warnings the Retirement page shows for a fixed-return run, in the page's order. */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { projectionWarnings } from "@/server/services/projection/compute-projection";

describe("projectionWarnings", () => {
  it("is the engine's warnings alone when nothing fell back", () => {
    const plan = { startsWithNoSaving: false, portfolioTotal: 5000 };
    expect(projectionWarnings(plan, ["Engine"])).toEqual(["Engine"]);
  });

  it("puts the payload's fallback first and the no-saving line last", () => {
    const bare = { startsWithNoSaving: true, portfolioTotal: 0 };
    expect(projectionWarnings(bare, ["Engine"])).toEqual([
      "No portfolio snapshot available — all starting balances default to $0",
      "Engine",
      "Your own contributions add up to $0 a year today, so the projection starts with no saving of yours. Add a contribution account on the Paycheck page, or set the amounts on Profiles → Contributions.",
    ]);
  });
});
