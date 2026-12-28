/** The notes' name for the Portfolio card that edits an account's job, payroll, link and tax
 *  type is the card's own title. */
import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { CONTRIBUTION_SETTINGS_PLACE } from "@/lib/config/contribution-settings-place";

describe("where an account's contribution settings are", () => {
  it("is named by the Portfolio card's title", () => {
    const card = readFileSync(
      "src/components/contributions/contribution-accounts.tsx",
      "utf8",
    );
    const title = /<CollapsibleSection\s+title="([^"]+)"/.exec(card)?.[1];
    expect(title).toBeDefined();
    expect(CONTRIBUTION_SETTINGS_PLACE).toBe(`Portfolio → ${title}`);
  });
});
