import { describe, it, expect } from "vitest";
import {
  readSimulationRunSettings,
  simulationRunSettingsFrom,
} from "@/lib/pure/simulation/run-settings";
import { SK_SIMULATION_RUN_SETTINGS } from "@/lib/constants/settings-keys";

describe("readSimulationRunSettings", () => {
  it("an install that never saved one runs 1,000 trials on Advanced, with nothing to note", () => {
    expect(readSimulationRunSettings(null)).toEqual({
      numTrials: 1000,
      taxMode: "advanced",
      unreadable: [],
    });
  });

  it("reads a saved count and tax mode, and a field never saved as its default", () => {
    expect(readSimulationRunSettings({ numTrials: 2500 })).toEqual({
      numTrials: 2500,
      taxMode: "advanced",
      unreadable: [],
    });
    expect(readSimulationRunSettings({ taxMode: "simple" })).toMatchObject({
      numTrials: 1000,
      taxMode: "simple",
    });
  });

  it("a saved value this version can't read reads as its default and is named", () => {
    expect(
      readSimulationRunSettings({ numTrials: 7000, taxMode: "flat", later: 1 }),
    ).toEqual({
      numTrials: 1000,
      taxMode: "advanced",
      unreadable: ["numTrials", "taxMode"],
    });
    expect(readSimulationRunSettings("1000").unreadable).toEqual([
      "numTrials",
      "taxMode",
    ]);
  });

  it("finds the setting among the rows a page or request has read", () => {
    const rows = [
      { key: "other", value: { numTrials: 5000 } },
      { key: SK_SIMULATION_RUN_SETTINGS, value: { numTrials: 2500 } },
    ];
    expect(simulationRunSettingsFrom(rows).numTrials).toBe(2500);
    expect(simulationRunSettingsFrom([]).numTrials).toBe(1000);
  });
});
