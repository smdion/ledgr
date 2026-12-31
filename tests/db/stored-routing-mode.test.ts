/** retirement_settings.withdrawal_routing_mode as read: a mode this version knows, or the default
 *  where a caller needs one to run. */
import { describe, expect, it } from "vitest";
import {
  knownRoutingMode,
  runningRoutingMode,
} from "@/lib/config/withdrawal-routing";

describe("knownRoutingMode", () => {
  it("knows the modes only, never an inherited key", () => {
    expect(knownRoutingMode("waterfall")).toBe("waterfall");
    for (const other of ["constructor", "toString", "Waterfall", "", null, 3])
      expect(knownRoutingMode(other)).toBeNull();
  });
});

describe("runningRoutingMode", () => {
  it("runs a known mode as itself and anything else as the default", () => {
    expect(runningRoutingMode("percentage")).toBe("percentage");
    for (const other of ["glide_path", "constructor", "", null, undefined])
      expect(runningRoutingMode(other)).toBe("bracket_filling");
  });
});
