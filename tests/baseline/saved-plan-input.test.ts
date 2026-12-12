/**
 * The saved plan input the server builds equals what the Retirement page sends with no edits
 * (usePlanEngineInput): for every baseline household, the Coast FIRE reading with no input and
 * the reading with the page's input are the same. Reads the recorded files only.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { HOUSEHOLDS } from "./households";
import { savedPlanInputOf } from "@/lib/pure/retirement/saved-plan-input";
import { defaultDecumulationConfig } from "@/lib/config/account-types";

const recorded = (household: string, variant: string) =>
  path.join(
    __dirname,
    "__baseline__",
    household,
    `projection.readings.getCoastFire[${variant}].json`,
  );

describe("the saved plan input", () => {
  it.each(HOUSEHOLDS.map((h) => h.key))(
    "%s: the reading with no input is the page's reading",
    (household) => {
      const page = recorded(household, "page");
      expect(existsSync(page)).toBe(true);
      expect(readFileSync(recorded(household, "saved"), "utf8")).toBe(
        readFileSync(page, "utf8"),
      );
    },
  );

  it("finds the page's cached Simulation run, so the comparison covers the run's half", () => {
    // The recording keeps numbers only, so `simulated` is there only when a run was found.
    const withRun = HOUSEHOLDS.filter((h) =>
      readFileSync(recorded(h.key, "saved"), "utf8").includes('"simulated"'),
    );
    expect(withRun.length).toBeGreaterThan(0);
  });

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
