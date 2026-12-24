import { describe, it, expect } from "vitest";
import { runningStrategyParams } from "@/lib/config/strategy-params";
import { getStrategyDefaults } from "@/lib/config/withdrawal-strategies";

describe("runningStrategyParams", () => {
  it("lays the saved params over the strategy's config defaults", () => {
    expect(
      runningStrategyParams("guyton_klinger", {
        guyton_klinger: { upperGuardrail: 0.7, skipInflationAfterLoss: false },
      }),
    ).toEqual({
      ...getStrategyDefaults("guyton_klinger"),
      upperGuardrail: 0.7,
      skipInflationAfterLoss: false,
    });
  });

  it("is the config defaults with nothing saved for the strategy", () => {
    expect(
      runningStrategyParams("guyton_klinger", { vpw: { withdrawalRate: 1 } }),
    ).toEqual(getStrategyDefaults("guyton_klinger"));
    expect(runningStrategyParams("fixed", undefined)).toEqual(
      getStrategyDefaults("fixed"),
    );
  });
});
