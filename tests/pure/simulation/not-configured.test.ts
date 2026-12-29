/**
 * The not-configured messages: one for each reason a Simulation or a projection can't run.
 * Covers: SIMULATION_NOT_CONFIGURED_MESSAGE, PROJECTION_NOT_CONFIGURED_MESSAGE,
 * isProjectionNotConfigured.
 */
import { describe, it, expect } from "vitest";
import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  SIMULATION_NOT_CONFIGURED_MESSAGE,
  isProjectionNotConfigured,
} from "@/lib/pure/simulation/not-configured";

describe("SIMULATION_NOT_CONFIGURED_MESSAGE", () => {
  it("names each reason a Simulation can't run", () => {
    expect(Object.keys(SIMULATION_NOT_CONFIGURED_MESSAGE).sort()).toEqual([
      "correlations_not_psd",
      "glide_path_mismatch",
      "no_asset_classes",
      "no_glide_path",
      "no_presets",
    ]);
  });

  it("tells the household the simulation can't run", () => {
    for (const message of Object.values(SIMULATION_NOT_CONFIGURED_MESSAGE))
      expect(message).toMatch(/can't run\.$/);
  });
});

describe("PROJECTION_NOT_CONFIGURED_MESSAGE", () => {
  it("names each reason a projection can't run, and only those are the projection's", () => {
    expect(Object.keys(PROJECTION_NOT_CONFIGURED_MESSAGE)).toEqual([
      "no_return_rate",
      "no_retirement_budget",
      "no_filing_status",
    ]);
    expect(isProjectionNotConfigured("mix_not_set_up")).toBe(false);
    expect(isProjectionNotConfigured("no_return_rate")).toBe(true);
    expect(isProjectionNotConfigured("no_glide_path")).toBe(false);
    expect(isProjectionNotConfigured("toString")).toBe(false);
    expect(isProjectionNotConfigured(null)).toBe(false);
  });

  it("tells the household why projections can't run", () => {
    expect(PROJECTION_NOT_CONFIGURED_MESSAGE.no_return_rate).toMatch(
      /^Set a growth rate first/,
    );
    expect(PROJECTION_NOT_CONFIGURED_MESSAGE.no_retirement_budget).toMatch(
      /^Set a Retirement budget first/,
    );
    expect(PROJECTION_NOT_CONFIGURED_MESSAGE.no_filing_status).toMatch(
      /^Set a filing status first/,
    );
  });
});
