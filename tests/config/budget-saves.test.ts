/** What Budget says when some of the amounts it saved were skipped: how many, and why. */
import { describe, expect, it } from "vitest";
import { skippedAmountsText } from "@/lib/config/display-labels/budget-saves";

describe("skippedAmountsText", () => {
  it("counts the skipped amounts and gives each reason once", () => {
    const text = skippedAmountsText(
      [
        { reason: "deleted" },
        { reason: "column-out-of-range" },
        { reason: "no-pay-schedule" },
        { reason: "no-pay-schedule" },
      ],
      3,
    );
    expect(text).toMatch(/^4 of 7 amounts couldn't be saved\. This budget/);
    expect(text.match(/This budget changed/g)).toHaveLength(1);
    expect(text.match(/no single pay schedule applies/g)).toHaveLength(1);
    expect(text).not.toMatch(/can't read/);
  });

  it("an entry this version can't read doesn't blame the budget", () => {
    const text = skippedAmountsText([{ reason: "unreadable-entry" }], 0);
    expect(text).toMatch(/^1 of 1 amounts couldn't be saved\. .*can't read/);
    expect(text).not.toMatch(/This budget changed/);
  });
});
