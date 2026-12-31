import { describe, expect, it } from "vitest";
import { pickProfileSettingsRow } from "@/lib/pure/household/retirement-profile";

const rows = [
  { id: "a", profileId: 1 },
  { id: "b", profileId: 2 },
];

describe("pickProfileSettingsRow", () => {
  it("picks the profile's own row", () => {
    expect(pickProfileSettingsRow(rows, 2)?.id).toBe("b");
  });

  it("with no profile, picks only a row outside every profile", () => {
    expect(pickProfileSettingsRow(rows, null)).toBeUndefined();
    expect(
      pickProfileSettingsRow([...rows, { id: "c", profileId: null }], null)?.id,
    ).toBe("c");
  });
});
