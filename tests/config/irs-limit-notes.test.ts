import { expect, it } from "vitest";
import { IRS_LIMITS_PLACE } from "@/lib/config/display-labels/irs-limit-notes";
import { settingsLocationLabel } from "@/lib/config/settings-sections";

it("the missing-limit note names the limits' place as Settings shows it", () => {
  expect(IRS_LIMITS_PLACE).toBe(settingsLocationLabel("taxdata", "limits"));
});
