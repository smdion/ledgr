import { describe, it, expect } from "vitest";
import { gkAnchorRangeOf } from "@/lib/pure/simulation/anchor-range";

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
