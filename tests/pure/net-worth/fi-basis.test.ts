/** The FI basis' rate (lib/pure/net-worth/fi-basis.ts): the active Retirement Profile's FI rate. */
import { describe, expect, it } from "vitest";
import { activeFiRate } from "@/lib/pure/net-worth/fi-basis";

describe("activeFiRate", () => {
  it("reads the active profile's FI rate, not another profile's", () => {
    expect(
      activeFiRate(
        [{ key: "active_retirement_profile_id", value: 2 }],
        [
          { id: 1, fiRate: "0.05" },
          { id: 2, fiRate: "0.03" },
        ],
      ),
    ).toEqual({ fiRate: 0.03, fiRateIsDefault: false });
  });

  it("reads the default FI rate with no profile, or a profile whose rate is empty", () => {
    for (const profiles of [[], [{ id: 1, fiRate: null }]])
      expect(activeFiRate([], profiles)).toEqual({
        fiRate: 0.04,
        fiRateIsDefault: true,
      });
  });
});
