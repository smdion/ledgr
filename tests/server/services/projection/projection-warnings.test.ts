/** The warnings the Retirement page shows for a fixed-return run, in the page's order. */
/* eslint-disable no-restricted-syntax -- as unknown as casts build a minimal payload without the unrelated fields */
import "../../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { projectionWarnings } from "@/server/services/projection/compute-projection";

type Payload = Parameters<typeof projectionWarnings>[0];

const payload = {
  activeContribs: [{ contributionValue: 100 }],
  noContribData: false,
  portfolioTotal: 5000,
} as unknown as Payload;

describe("projectionWarnings", () => {
  it("is the engine's warnings alone when nothing fell back", () => {
    expect(projectionWarnings(payload, ["Engine"])).toEqual(["Engine"]);
  });

  it("puts the payload's fallbacks first and the missing-account line last", () => {
    const bare = {
      activeContribs: [{ contributionValue: null }, {}],
      noContribData: true,
      portfolioTotal: 0,
    } as unknown as Payload;
    expect(projectionWarnings(bare, ["Engine"])).toEqual([
      "2 contribution account(s) have no contribution value set — defaulting to $0",
      "No portfolio snapshot available — all starting balances default to $0",
      "Engine",
      "No contribution accounts found — projections may be inaccurate. Add contribution accounts on the Paycheck page.",
    ]);
  });
});
