/** The FI basis' withdrawal rate (lib/pure/net-worth/fi-basis.ts), on an invented two-person household. */
import { describe, expect, it } from "vitest";
import { fiWithdrawalRate } from "@/lib/pure/net-worth/fi-basis";

const people = [
  { id: 1, isPrimaryUser: true },
  { id: 2, isPrimaryUser: false },
];

describe("fiWithdrawalRate", () => {
  it("reads the primary person's rate on the active retirement profile", () => {
    expect(
      fiWithdrawalRate(
        [],
        people,
        [
          { profileId: 1, personId: 2, withdrawalRate: "0.05" },
          { profileId: 1, personId: 1, withdrawalRate: "0.035" },
        ],
        [{ id: 1 }],
      ),
    ).toEqual({ withdrawalRate: 0.035, withdrawalRateIsDefault: false });
  });

  it("falls back to the default withdrawal rate with no settings row", () => {
    expect(fiWithdrawalRate([], people, [], [])).toEqual({
      withdrawalRate: 0.04,
      withdrawalRateIsDefault: true,
    });
  });
});
