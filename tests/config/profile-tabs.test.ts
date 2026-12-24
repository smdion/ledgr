import { describe, it, expect } from "vitest";
import {
  PROFILE_TABS,
  RETIREMENT_PROFILE_PLACE,
  CONTRIBUTION_PROFILE_PLACE,
  profilesHref,
} from "@/lib/config/profile-tabs";
import { resolveReturnRateForAge } from "@/lib/pure/engine/growth-application";

describe("where a Retirement Profile's settings are", () => {
  it("is named the way the page shows it, and the link opens that tab", () => {
    const tab = PROFILE_TABS.find((t) => t.key === "retirement");
    expect(RETIREMENT_PROFILE_PLACE).toBe(`Profiles → ${tab?.label}`);
    expect(profilesHref("retirement")).toBe("/profiles?tab=retirement");
  });

  it("names Contribution Profiles' tab the way the page shows it", () => {
    const tab = PROFILE_TABS.find((t) => t.key === "contributions");
    expect(CONTRIBUTION_PROFILE_PLACE).toBe(`Profiles → ${tab?.label}`);
  });

  it("is not where growth rates are: a missing one names their section", () => {
    expect(() => resolveReturnRateForAge(new Map(), 40)).toThrow(
      "Add growth rates in Settings → Reference Data → Growth and glide paths.",
    );
  });
});
