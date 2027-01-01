import { describe, it, expect } from "vitest";
import {
  PROFILE_TABS,
  RETIREMENT_PROFILE_PLACE,
  CONTRIBUTION_PROFILE_PLACE,
  SALARY_PROFILE_PLACE,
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

  it("names Salary Profiles' tab the way the page shows it", () => {
    const tab = PROFILE_TABS.find((t) => t.key === "salary");
    expect(SALARY_PROFILE_PLACE).toBe(`Profiles → ${tab?.label}`);
  });

  it("is where a profile's growth is chosen: a missing rate names it", () => {
    expect(() => resolveReturnRateForAge(new Map(), 40)).toThrow(
      `Choose what the profile grows at in ${RETIREMENT_PROFILE_PLACE}.`,
    );
  });
});
