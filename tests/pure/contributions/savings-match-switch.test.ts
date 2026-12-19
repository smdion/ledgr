import { describe, expect, it } from "vitest";
import { excludesSavingsMatch } from "@/lib/pure/contributions/savings-match-switch";

describe("excludesSavingsMatch", () => {
  it("reads an unset choice as auto, which follows the high-income line", () => {
    for (const unset of [null, undefined, "auto"]) {
      expect(excludesSavingsMatch(unset, true)).toBe(true);
      expect(excludesSavingsMatch(unset, false)).toBe(false);
    }
  });

  it("lets a set choice win over the line", () => {
    expect(excludesSavingsMatch("include", true)).toBe(false);
    expect(excludesSavingsMatch("exclude", false)).toBe(true);
  });
});
