/**
 * The saved plan input the server builds is what the Retirement page sends with no edits
 * (usePlanEngineInput). That the two give one Coast FIRE reading is checked on every baseline
 * household, on both databases, in router-suite.ts.
 */
import { describe, it, expect } from "vitest";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";

describe("the saved plan input", () => {
  it("is the active profiles and the saved snapshot pick", () => {
    expect(savedPlanInputOf(12)).toEqual({ snapshotId: 12 });
    expect(savedPlanInputOf(undefined)).toEqual({});
    // An unreadable pick reads the latest snapshot, as on the page.
    expect(savedPlanInputOf("not an id")).toEqual({});
  });
});
