/** What the Strategy comparison runs a strategy the plan doesn't use on. */
import { describe, expect, it } from "vitest";
import { comparedStrategyParams } from "@/lib/pure/retirement/social-security-in-amount";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { getStrategyDefaults } from "@/lib/config/withdrawal-strategies";

describe("what the comparison runs a strategy on", () => {
  const saved = buildStrategyParams({
    ssInAmount: true,
    enFloorPercent: "0.5",
  });

  it("is its defaults with the household's one choice", () => {
    expect(comparedStrategyParams("endowment", saved)).toEqual({
      ...getStrategyDefaults("endowment"),
      ssInAmount: true,
    });
  });

  it("is the defaults alone for a strategy with no switch", () => {
    expect(comparedStrategyParams("fixed", saved)).toEqual(
      getStrategyDefaults("fixed"),
    );
  });
});
