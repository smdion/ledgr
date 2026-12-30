/** One Social Security choice for every balance strategy: what a save writes and what the comparison
 *  runs a strategy on. The saves on a database are in routers/retirement-crud.test.ts. */
import { describe, expect, it } from "vitest";
import {
  comparedStrategyParams,
  socialSecurityInAmountToSave,
} from "@/lib/pure/retirement/social-security-in-amount";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { getStrategyDefaults } from "@/lib/config/withdrawal-strategies";

const every = (value: boolean | null) => ({
  cpSsInAmount: value,
  enSsInAmount: value,
  vdSsInAmount: value,
  rmdSsInAmount: value,
  vpwSsInAmount: value,
});

describe("the Social Security choice a save writes", () => {
  const stored = { ...every(false), cpSsInAmount: true };

  it("goes to every strategy, and follows a change of strategy", () => {
    expect(
      socialSecurityInAmountToSave({ enSsInAmount: true }, undefined),
    ).toEqual(every(true));
    expect(
      socialSecurityInAmountToSave(
        { withdrawalStrategy: "endowment" },
        { ...stored, withdrawalStrategy: "constant_percentage" },
      ),
    ).toEqual(every(true));
  });

  it("is left alone when the strategy stays, or the one left has no switch", () => {
    const save = { withdrawalStrategy: "fixed" };
    expect(
      socialSecurityInAmountToSave(save, {
        ...stored,
        withdrawalStrategy: "fixed",
      }),
    ).toEqual({});
    expect(
      socialSecurityInAmountToSave(
        { withdrawalStrategy: "vpw" },
        { ...stored, withdrawalStrategy: "fixed" },
      ),
    ).toEqual({});
  });
});

describe("what the comparison runs a strategy on", () => {
  const saved = buildStrategyParams({
    ...every(false),
    cpSsInAmount: true,
    enFloorPercent: "0.5",
    vdSsInAmount: true,
  });

  it("is its defaults with the running strategy's choice", () => {
    expect(
      comparedStrategyParams("endowment", "constant_percentage", saved),
    ).toEqual({ ...getStrategyDefaults("endowment"), ssInAmount: true });
  });

  it("is its own stored choice while the running strategy has none", () => {
    expect(
      comparedStrategyParams("vanguard_dynamic", "fixed", saved),
    ).toMatchObject({ ssInAmount: true });
    expect(comparedStrategyParams("vpw", "fixed", saved)).toMatchObject({
      ssInAmount: false,
    });
  });

  it("is the defaults alone for a strategy with no switch", () => {
    expect(
      comparedStrategyParams("fixed", "constant_percentage", saved),
    ).toEqual(getStrategyDefaults("fixed"));
  });
});
