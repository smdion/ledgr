import { describe, it, expect } from "vitest";
import { pickActiveProfile } from "@/lib/pure/household/active-profile";
import { pickBudgetProfileOrActive } from "@/lib/pure/budget/picked-profile";
import { resolveSyncTarget } from "@/lib/pure/budget/sync-target";

const low = { id: 4, isActive: true, columnLabels: ["A"] };
const high = { id: 9, isActive: true, columnLabels: ["A"] };
const inactive = { id: 1, isActive: false, columnLabels: ["A"] };

describe("pickActiveProfile", () => {
  it("reads two rows marked active as the lowest id, in either row order", () => {
    expect(pickActiveProfile([low, high])).toBe(low);
    expect(pickActiveProfile([high, low])).toBe(low);
    expect(pickActiveProfile([high, inactive, low])).toBe(low);
  });

  it("reads one row marked active as that row, and none as no profile", () => {
    expect(pickActiveProfile([inactive, high])).toBe(high);
    expect(pickActiveProfile([inactive])).toBeUndefined();
    expect(pickActiveProfile([])).toBeUndefined();
  });

  it("gives the same Budget Profile to the readers built on it, in either row order", () => {
    for (const rows of [
      [low, high],
      [high, low],
    ]) {
      expect(pickBudgetProfileOrActive(rows, null)).toBe(low);
      expect(resolveSyncTarget(undefined, rows).profile).toBe(low);
    }
  });
});
