/** What the Simulation centres on, read from the household's saved settings. */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { savedReturnCentre } from "@/server/services/simulation/simulation-preset";
import { SK_SIMULATION_RETURN_CENTRE } from "@/lib/constants/settings-keys";

const row = (value: unknown) => [{ key: SK_SIMULATION_RETURN_CENTRE, value }];

describe("savedReturnCentre", () => {
  it("reads the return table when nothing is saved", () => {
    expect(savedReturnCentre([])).toBe("table");
    expect(savedReturnCentre([{ key: "other", value: "preset" }])).toBe(
      "table",
    );
  });

  it("reads the saved choice", () => {
    expect(savedReturnCentre(row("preset"))).toBe("preset");
    expect(savedReturnCentre(row("table"))).toBe("table");
  });

  it("reads a value this version does not know as the return table", () => {
    expect(savedReturnCentre(row("elsewhere"))).toBe("table");
    expect(savedReturnCentre(row(7))).toBe("table");
  });
});
