/** A contribution saved with no sub-type takes its tracked account's, where the kind counts. */
import { describe, expect, it } from "vitest";
import { contributionSubType } from "@/lib/pure/contributions/contribution-sub-type";

describe("contributionSubType", () => {
  it.each([
    ["none of its own, on a stock plan's account", null, "ESPP", "ESPP"],
    ["its own", "ESPP", null, "ESPP"],
    ["its own over the account's", "RSU", "ESPP", "RSU"],
    ["a name that changes nothing", null, "Long term", null],
    ["no tracked account", null, undefined, null],
  ])("%s", (_, own, tracked, counted) => {
    const row = { accountType: "brokerage", subType: own };
    expect(contributionSubType(row, tracked)).toBe(counted);
  });

  it("leaves this year's money to a rollover's account as the plain type", () => {
    const row = { accountType: "401k", subType: null };
    expect(contributionSubType(row, "Rollover")).toBeNull();
  });
});
