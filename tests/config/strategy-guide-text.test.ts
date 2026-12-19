/**
 * The Strategy Guide names a parameter's default through its field, never as
 * a literal: `{key}` in the config reads as that field's default, and
 * `{stabilityFloor}` as the Simulation's stability threshold.
 */
import { describe, it, expect } from "vitest";
import {
  WITHDRAWAL_STRATEGY_CONFIG,
  getAllStrategyKeys,
  getStrategyDefaults,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import { paramText, strategyGuideText } from "@/lib/config/strategy-guide-text";
import { formatParamValue } from "@/lib/config/param-value-format";
import { guideStrings } from "./guide-strings";

describe("formatParamValue", () => {
  it.each([
    [{ type: "percent" } as const, 0.05, "5%"],
    [{ type: "percent" } as const, 0.025, "2.5%"],
    [{ type: "percent" } as const, 1.2, "120%"],
    [{ type: "number" } as const, 10, "10"],
    [{ type: "boolean" } as const, true, "on"],
    [{ type: "boolean" } as const, false, "off"],
  ])("a %o field's %s reads %s", (field, value, text) => {
    expect(formatParamValue(field, value)).toBe(text);
  });
});

describe("strategyGuideText", () => {
  it.each([...getAllStrategyKeys()])(
    "%s's guide names no default as a literal",
    (key) => {
      const raw = guideStrings(WITHDRAWAL_STRATEGY_CONFIG[key].guide);
      const literal = /\d[\d.]*%?\)? by default|\b(on|off),? by default/;
      expect(raw.filter((s) => literal.test(s))).toEqual([]);
    },
  );

  it.each([...getAllStrategyKeys()])(
    "%s's guide reads every field it names",
    (key) => {
      const text = guideStrings(strategyGuideText(key));
      expect(text.filter((s) => /[{}]/.test(s))).toEqual([]);
    },
  );

  it.each<[WithdrawalStrategyType, string]>([
    ["constant_percentage", "Each year, withdraw 5% of whatever"],
    ["constant_percentage", "A nominal floor at 90% of your initial"],
    ["endowment", "Withdraw 5% of the 10-year rolling average"],
    ["guyton_klinger", "The Upper Guardrail is 80% of the anchor rate"],
    ["guyton_klinger", "This is Skip Inflation After Loss, on by default."],
    ["spending_decline", "the 2% real decline means"],
    ["vanguard_dynamic", "the Floor (2.5% by default)"],
    ["vpw", "the end age (100 by default)"],
  ])("%s reads its default: %s", (key, sentence) => {
    expect(guideStrings(strategyGuideText(key)).join(" ")).toContain(sentence);
  });

  it.each<[WithdrawalStrategyType, string]>([
    ["forgo_inflation_after_loss", "can fall below 75% of it"],
    ["rmd_spending", "A year below 75% of the budget"],
    ["guyton_klinger", "a year below 75% of your Retirement budget"],
    ["spending_decline", "falls below 75% of your Retirement budget"],
    ["constant_percentage", "A year below 75% of the budget"],
    ["vanguard_dynamic", "a year below 75% of the budget"],
    ["vpw", "A year below 75% of the budget"],
  ])("%s reads the stability floor: %s", (key, text) => {
    const raw = guideStrings(WITHDRAWAL_STRATEGY_CONFIG[key].guide).join(" ");
    expect(raw).toContain("{stabilityFloor}");
    expect(raw).not.toContain("75%");
    expect(guideStrings(strategyGuideText(key)).join(" ")).toContain(text);
  });

  // Worked from the defaults by hand: a changed default fails here, naming
  // the sentence to work again.
  it.each<[WithdrawalStrategyType, string, Record<string, number | boolean>]>([
    ["spending_decline", "~5.0% vs ~3.9%", { annualDeclineRate: 0.02 }],
    // Worked in the answer key's sim/T11: 0.98^14 is 75.4%, 0.98^15 is 73.9%.
    ["spending_decline", "year 16 falls below", { annualDeclineRate: 0.02 }],
    [
      "vanguard_dynamic",
      "a tighter floor than ceiling",
      { ceilingPercent: 0.05, floorPercent: 0.025 },
    ],
    ["vanguard_dynamic", "a 2.5% floor still spends", { floorPercent: 0.025 }],
    ["vpw", "the defaults, it's 5.0%", { cap: 0.1, endAge: 100 }],
  ])("%s's worked example %s holds at its defaults", (key, text, from) => {
    expect(guideStrings(strategyGuideText(key)).join(" ")).toContain(text);
    expect(getStrategyDefaults(key)).toMatchObject(from);
  });

  it("VPW's worked 5.0% holds at its method's returns and stock share", () => {
    expect(WITHDRAWAL_STRATEGY_CONFIG.vpw.fixedParams).toMatchObject({
      stockReturn: 0.05,
      bondReturn: 0.019,
      stockShare: 0.6,
    });
  });
});

describe("paramText: a param tooltip reads its defaults from the fields", () => {
  it.each([...getAllStrategyKeys()])(
    "%s's tooltips read every field they name",
    (key) => {
      const config = WITHDRAWAL_STRATEGY_CONFIG[key];
      const tips = config.paramFields.flatMap((f) =>
        f.tooltip ? [paramText(f.tooltip, config)] : [],
      );
      expect(tips.filter((t) => /[{}]/.test(t))).toEqual([]);
    },
  );

  it.each([
    [
      "ceilingPercent",
      "5% by default: real spending can grow at most 5% a year",
    ],
    [
      "floorPercent",
      "2.5% by default: real spending can fall at most 2.5% a year",
    ],
  ])(
    "Vanguard's %s tooltip states no number and reads its default",
    (key, text) => {
      const config = WITHDRAWAL_STRATEGY_CONFIG.vanguard_dynamic;
      const tip = config.paramFields.find((f) => f.key === key)?.tooltip;
      expect(tip).not.toMatch(/\d/);
      expect(paramText(tip ?? "", config)).toContain(text);
    },
  );
});
