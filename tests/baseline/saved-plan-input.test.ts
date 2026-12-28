/**
 * The saved plan input the server builds is what the Retirement page sends with no edits
 * (usePlanEngineInput). That the two give one Coast FIRE reading is checked on every baseline
 * household, on both databases, in router-suite.ts.
 */
import { describe, it, expect } from "vitest";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";
import { defaultDecumulationConfig } from "@/lib/config/account-types";

describe("the saved plan input", () => {
  it("is the active profiles, the saved snapshot pick and the page's tax preference", () => {
    const decumulationDefaults = {
      withdrawalTaxPreference:
        defaultDecumulationConfig().withdrawalTaxPreference,
    };
    expect(savedPlanInputOf(12)).toEqual({
      snapshotId: 12,
      decumulationDefaults,
    });
    expect(savedPlanInputOf(undefined)).toEqual({ decumulationDefaults });
    // An unreadable pick reads the latest snapshot, as on the page.
    expect(savedPlanInputOf("not an id")).toEqual({ decumulationDefaults });
  });
});
