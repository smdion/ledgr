import { describe, expect, it } from "vitest";
import { keptShare } from "@/lib/pure/contributions/kept-share";

describe("keptShare", () => {
  it("is the capped money over the configured money: 23,500 of 30,000 is 47/60", () => {
    expect(
      keptShare({ cappedAnnual: 23_500, moneyIn: 0, overBy: 6_500 }, 30_000),
    ).toBe(23_500 / 30_000);
  });

  it("cuts only what is to come: 20,000 in and 10,000 to come, held to 24,500, keeps 4,500 of it", () => {
    expect(
      keptShare(
        { cappedAnnual: 24_500, moneyIn: 20_000, overBy: 5_500 },
        10_000,
      ),
    ).toBe(4_500 / 10_000);
  });

  it("is exactly 1 for a row its caps don't cut", () => {
    expect(
      keptShare({ cappedAnnual: 12_345.67, moneyIn: 0, overBy: 0 }, 12_345.67),
    ).toBe(1);
  });

  it("is 1 for a row with nothing to come", () => {
    expect(keptShare({ cappedAnnual: 0, moneyIn: 0, overBy: 0 }, 0)).toBe(1);
  });
});
