/**
 * The not-configured messages: one for each reason a Simulation or a projection can't run.
 * Covers: SIMULATION_NOT_CONFIGURED_MESSAGE, PROJECTION_NOT_CONFIGURED_MESSAGE.
 */
import { describe, it, expect } from "vitest";
import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  SIMULATION_NOT_CONFIGURED_MESSAGE,
} from "@/lib/pure/simulation/not-configured";

describe("SIMULATION_NOT_CONFIGURED_MESSAGE", () => {
  it("names each reason a Simulation can't run", () => {
    expect(Object.keys(SIMULATION_NOT_CONFIGURED_MESSAGE).sort()).toEqual([
      "correlations_not_psd",
      "glide_path_mismatch",
      "no_asset_classes",
      "no_glide_path",
      "no_growth_choice",
      "no_presets",
      "no_typed_rates",
    ]);
  });

  it("asks for the growth choice or its typed rates, and says the others can't run", () => {
    const { no_growth_choice, no_typed_rates, ...others } =
      SIMULATION_NOT_CONFIGURED_MESSAGE;
    expect(no_typed_rates).toMatch(/^Type your growth rates by age\./);
    expect(no_growth_choice).toMatch(
      /^Choose what this Retirement profile grows at\./,
    );
    for (const message of Object.values(others))
      expect(message).toMatch(/can't run\.$/);
  });
});

describe("PROJECTION_NOT_CONFIGURED_MESSAGE", () => {
  it("is every reason the growth can't run, and a missing Retirement budget", () => {
    expect(Object.keys(PROJECTION_NOT_CONFIGURED_MESSAGE)).toEqual([
      ...Object.keys(SIMULATION_NOT_CONFIGURED_MESSAGE),
      "no_retirement_budget",
      "no_filing_status",
    ]);
    expect(PROJECTION_NOT_CONFIGURED_MESSAGE.no_retirement_budget).toMatch(
      /^Set a Retirement budget first/,
    );
    expect(PROJECTION_NOT_CONFIGURED_MESSAGE.no_filing_status).toMatch(
      /^Set a filing status first/,
    );
  });
});
