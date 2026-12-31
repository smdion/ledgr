/**
 * One stored "Social Security comes out of this amount" from the five earlier versions kept, as the
 * restore step runs it: the running strategy's own choice, so no plan moves. Invented rows only.
 */
import { describe, it, expect } from "vitest";
import { SOCIAL_SECURITY_IN_AMOUNT_CONVERTER as CONVERTER } from "@/lib/db/migrate/v0128-social-security-in-amount";
import { expectRestoreReplaySafe } from "./converter-replay";

const every = (value: unknown) => ({
  cp_ss_in_amount: value,
  en_ss_in_amount: value,
  vd_ss_in_amount: value,
  rmd_ss_in_amount: value,
  vpw_ss_in_amount: value,
});

describe("one Social Security choice", () => {
  it.each([
    [
      "the running strategy's own",
      "endowment",
      { en_ss_in_amount: true },
      true,
    ],
    ["its own as SQLite stores it", "vpw", { vpw_ss_in_amount: 1 }, true],
    [
      "off where the running strategy holds none, whatever the others hold",
      "vpw",
      { ...every(true), vpw_ss_in_amount: null },
      false,
    ],
    [
      "the one all five hold, for a strategy without it",
      "fixed",
      every(true),
      true,
    ],
    [
      "off for a strategy without it when the five differ, as before v0.9.5",
      "guyton_klinger",
      { ...every(true), vpw_ss_in_amount: null },
      false,
    ],
    [
      "a choice already saved, old columns left behind",
      "fixed",
      { ...every(true), ss_in_amount: false },
      false,
    ],
  ])("is %s", (_, withdrawal_strategy, stored, expected) => {
    const { retirement_settings } = expectRestoreReplaySafe(CONVERTER, {
      retirement_settings: [{ id: 1, withdrawal_strategy, ...stored }],
    });
    expect(retirement_settings).toEqual([
      { id: 1, withdrawal_strategy, ...stored, ss_in_amount: expected },
    ]);
  });

  it("stays unset where nothing was ever chosen, which reads as off", () => {
    const row = { id: 1, withdrawal_strategy: "vpw", ...every(null) };
    expect(CONVERTER.convert({ retirement_settings: [row] }).updates).toEqual(
      [],
    );
  });
});
