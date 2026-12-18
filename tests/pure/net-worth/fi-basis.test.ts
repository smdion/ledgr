/** The FI basis' rate (lib/pure/net-worth/fi-basis.ts): the active Retirement Profile's FI rate. */
import { describe, expect, it } from "vitest";
import { fiWithdrawalRate } from "@/lib/pure/net-worth/fi-basis";

describe("fiWithdrawalRate", () => {
  it("reads the active profile's FI rate, not another profile's", () => {
    expect(
      fiWithdrawalRate(
        [{ key: "active_retirement_profile_id", value: 2 }],
        [
          { id: 1, fiRate: "0.05" },
          { id: 2, fiRate: "0.03" },
        ],
      ),
    ).toEqual({ withdrawalRate: 0.03, withdrawalRateIsDefault: false });
  });

  it("reads the default FI rate with no profile, or a profile whose rate is empty", () => {
    for (const profiles of [[], [{ id: 1, fiRate: null }]])
      expect(fiWithdrawalRate([], profiles)).toEqual({
        withdrawalRate: 0.04,
        withdrawalRateIsDefault: true,
      });
  });
});
