import { describe, expect, it } from "vitest";
import { ownSaving, partMoneyIn } from "@/lib/pure/retirement/own-saving";

describe("ownSaving", () => {
  it("is the contribution less the brokerage ramp", () => {
    expect(ownSaving({ contribution: 5000, rampContribution: 1200 })).toBe(
      3800,
    );
  });

  it("is the whole contribution on a part that states no ramp", () => {
    expect(ownSaving({ contribution: 5000 })).toBe(5000);
  });
});

describe("partMoneyIn", () => {
  it("is the contribution plus the match", () => {
    expect(partMoneyIn({ contribution: 5000, employerMatch: 750 })).toBe(5750);
  });
});
