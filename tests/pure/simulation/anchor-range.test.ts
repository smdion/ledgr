import { describe, it, expect } from "vitest";
import {
  gkAnchorRangeOf,
  gkBandOf,
  gkRailsOf,
} from "@/lib/pure/simulation/anchor-range";
import { getStrategyDefaults } from "@/lib/config/withdrawal-strategies";

const middleHalf = { p25: 0.03, p50: 0.04, p75: 0.05 };

describe("gkAnchorRangeOf", () => {
  it("reads the first band that has an anchor range", () => {
    const bands = [
      { assumptions: undefined },
      {
        assumptions: {
          expectedReturn: 0.06,
          volatility: 0.1,
          drawnReturn: middleHalf,
          gkAnchorRange: { p25: 0.035, p75: 0.045 },
        },
      },
    ];
    expect(gkAnchorRangeOf(bands)).toEqual({ p25: 0.035, p75: 0.045 });
  });

  it("is undefined with no anchor or no run", () => {
    expect(gkAnchorRangeOf([{ assumptions: undefined }])).toBeUndefined();
    expect(gkAnchorRangeOf(undefined)).toBeUndefined();
  });
});

describe("gkBandOf", () => {
  it("reads each saved param, else its config default", () => {
    expect(
      gkBandOf({
        withdrawalStrategy: "guyton_klinger",
        strategyParams: {
          guyton_klinger: { upperGuardrail: 0.7, decreasePercent: 0.2 },
        },
      }),
    ).toEqual({
      upperGuardrail: 0.7,
      lowerGuardrail: getStrategyDefaults("guyton_klinger").lowerGuardrail,
      increasePercent: getStrategyDefaults("guyton_klinger").increasePercent,
      decreasePercent: 0.2,
    });
  });

  it("is null under any other strategy", () => {
    expect(gkBandOf({ withdrawalStrategy: "fixed" })).toBeNull();
  });
});

describe("gkRailsOf", () => {
  it("puts the rails at the anchor times each factor", () => {
    const rails = gkRailsOf(0.05, {
      upperGuardrail: 0.8,
      lowerGuardrail: 1.2,
      increasePercent: 0.1,
      decreasePercent: 0.15,
    });
    expect(rails.low).toBeCloseTo(0.04, 12);
    expect(rails.high).toBeCloseTo(0.06, 12);
    expect(rails).toMatchObject({ raise: 0.1, cut: 0.15 });
  });
});
