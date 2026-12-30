/**
 * Tests for display-labels utility functions.
 * Covers wealthScoreTier, unresolvedLumpSumNote, withHsaCoverage and
 * emptyTaxBucketMap (tax-treatment-buckets), and the emergency fund's
 * still-needed label (savings).
 */
import { describe, it, expect } from "vitest";
import { wealthScoreTier, withHsaCoverage } from "@/lib/config/display-labels";
import { formatWealthScore } from "@/lib/utils/format";
import {
  BLENDED_RETURN_TILE,
  blendedReturnRow,
  GROWTH_RATE_TODAY,
  glidePathDescription,
  growthRateToday,
  SIMULATION_BAR_LABELS,
  YOUR_RATE_NOTE,
} from "@/lib/config/display-labels/simulation";
import {
  glidePathMixName,
  strategyRunNote,
} from "@/lib/config/display-labels/glide-path-names";
import {
  glidePathName,
  SIMULATION_PRESET_LABELS,
  unresolvedLumpSumNote,
} from "@/lib/config/display-labels/retirement-projection";
import { glidePathStocksText } from "@/lib/config/display-labels/growth-picks";
import { PLAN_SETTINGS_MEANINGS } from "@/server/readings/meanings/plan-settings";
import { emptyTaxBucketMap } from "@/lib/config/tax-treatment-buckets";
import {
  efundNeedKind,
  efundNeededLabel,
  poolShareLabel,
  savingsPoolNotes,
} from "@/lib/config/display-labels/savings";

describe("emptyTaxBucketMap", () => {
  it("returns a zero-initialized tax bucket map", () => {
    const map = emptyTaxBucketMap();
    expect(map).toEqual({ preTax: 0, taxFree: 0, hsa: 0, afterTax: 0 });
  });

  it("returns a fresh object each call", () => {
    const a = emptyTaxBucketMap();
    const b = emptyTaxBucketMap();
    a.preTax = 999;
    expect(b.preTax).toBe(0);
  });
});

describe("wealthScoreTier", () => {
  it("returns PAW for score >= 2.0", () => {
    const result = wealthScoreTier(2.5);
    expect(result.tier).toBe("paw");
    expect(result.label).toContain("PAW");
    expect(result.shortLabel).toContain("PAW");
  });

  it("returns PAW at the 2.0 boundary", () => {
    const result = wealthScoreTier(2.0);
    expect(result.tier).toBe("paw");
  });

  it("returns close from 1.5 to under 2", () => {
    expect(wealthScoreTier(1.5).tier).toBe("close");
    expect(wealthScoreTier(1.99).tier).toBe("close");
  });

  it("returns AAW from 1 to under 1.5", () => {
    const result = wealthScoreTier(1);
    expect(result.tier).toBe("aaw");
    expect(result.label).toContain("AAW");
    expect(result.shortLabel).toContain("AAW");
    expect(wealthScoreTier(1.49).tier).toBe("aaw");
  });

  it("returns below under 1, zero and negative net worth included", () => {
    for (const score of [0.99, 0.5, 0, -0.4])
      expect(wealthScoreTier(score).tier).toBe("below");
  });
});

it("formatWealthScore keeps two decimals, so 1.96 doesn't read as 2", () => {
  expect(formatWealthScore(1.96)).toBe("1.96×");
});

describe("unresolvedLumpSumNote", () => {
  const brokerages = {
    amount: "$1,000.00",
    typeLabel: "Brokerage",
    sideLabel: null,
    parentLabel: "Portfolio",
  };

  it("words a gone account, with and without its saved name, and no side for a one-side type", () => {
    const gone = { year: 2030, reason: "accountGone" } as const;
    expect(unresolvedLumpSumNote(gone, brokerages)).toBe(
      "A lump sum of $1,000.00 in 2030 matches no single account: its saved account is gone. It is shared by balance among the Brokerage accounts in Portfolio.",
    );
    expect(
      unresolvedLumpSumNote(
        { ...gone, targetAccountName: "Old Brokerage" },
        brokerages,
      ),
    ).toContain('its saved account "Old Brokerage" is gone.');
  });

  it("words a name several accounts share", () => {
    expect(
      unresolvedLumpSumNote(
        {
          year: 2030,
          reason: "nameMatchesSeveral",
          targetAccountName: "IRA",
          label: "Gift",
        },
        {
          amount: "$1,000.00",
          typeLabel: "IRA",
          sideLabel: "Roth",
          parentLabel: "Retirement",
        },
      ),
    ).toBe(
      'Lump sum "Gift" of $1,000.00 in 2030 matches no single account: several accounts are named "IRA". It is shared by balance among the Roth IRA accounts in Retirement.',
    );
  });
});

describe("withHsaCoverage", () => {
  it("adds the row's stored coverage to the tax type label", () => {
    expect(withHsaCoverage("HSA", "family", "family")).toBe("HSA · Family");
    expect(withHsaCoverage("HSA", "self_only", "self_only")).toBe(
      "HSA · Self Only",
    );
  });

  it("keeps the label alone with no coverage, or one it has no label for", () => {
    expect(withHsaCoverage("HSA", null, null)).toBe("HSA");
    expect(withHsaCoverage("HSA", "unknown", "unknown")).toBe("HSA");
  });

  it("adds the Family limit when the limit is sized at Family and the row isn't", () => {
    expect(withHsaCoverage("HSA", "self_only", "family")).toBe(
      "HSA · Self Only (Family limit)",
    );
    expect(withHsaCoverage("HSA", null, "family")).toBe("HSA (Family limit)");
    expect(withHsaCoverage("HSA", "family", "family")).toBe("HSA · Family");
  });
});

describe("efundNeededLabel", () => {
  it("prompts for essentials when there is no target ($0 essentials)", () => {
    expect(efundNeedKind(null)).toBe("unset");
    expect(efundNeededLabel(null)).toBe("Set essential expenses");
    expect(efundNeededLabel(null, true)).toBe("Set essential expenses");
  });

  it("reads funded at or past the target, to the cent", () => {
    expect(efundNeedKind(0.004)).toBe("funded");
    expect(efundNeededLabel(-250)).toBe("Fully funded");
    expect(efundNeededLabel(0, true)).toBe("Fully funded");
  });

  it("names the amount short, with or without 'remaining'", () => {
    expect(efundNeedKind(0.01)).toBe("short");
    expect(efundNeededLabel(2_500)).toBe("$2,500.00");
    expect(efundNeededLabel(2_500, true)).toBe("$2,500.00 remaining");
  });
});

describe("the Simulation's blended return says it is today's", () => {
  it("reads one label and meaning on the row, the tile and the chat", () => {
    const row = blendedReturnRow({
      preset: "default",
      blendedMedianRate: 0.07,
    });
    expect(row.label).toBe(GROWTH_RATE_TODAY.label);
    expect(row.label).toMatch(/today/i);
    expect(row.tip).toContain(GROWTH_RATE_TODAY.means);
    expect(growthRateToday()).toBe(GROWTH_RATE_TODAY.label.toLowerCase());
    expect(Object.keys(PLAN_SETTINGS_MEANINGS.blendedReturn).sort()).toEqual([
      "calculation",
      "label",
      "means",
    ]);
    expect(PLAN_SETTINGS_MEANINGS.blendedReturn.label).toBe(
      GROWTH_RATE_TODAY.label,
    );
    expect(PLAN_SETTINGS_MEANINGS.blendedReturn.means).toBe(
      GROWTH_RATE_TODAY.means,
    );
  });

  it("the tile leads with the compounding rate and names the yearly average in its tip", () => {
    expect(BLENDED_RETURN_TILE.name).toMatch(/today/i);
    expect(BLENDED_RETURN_TILE.name.toLowerCase()).not.toBe(growthRateToday());
    const head = BLENDED_RETURN_TILE.tipHead(0.0895).join(" ");
    expect(head).toContain(GROWTH_RATE_TODAY.label);
    expect(head).toContain("8.95%");
    expect(head).toContain(GROWTH_RATE_TODAY.means);
  });
});

describe("savings pool words", () => {
  it("words a % goal's share of the pool after the $ goals", () => {
    expect(poolShareLabel(39.6)).toBe("40% of the pool after dollar goals");
  });

  it("notes each case the pool can't fill as set, and none when it can", () => {
    const notes = (dollarsOverSurplus: boolean, percentsOver100: boolean) =>
      savingsPoolNotes({ dollarsOverSurplus, percentsOver100 });
    expect(notes(false, false)).toEqual([]);
    expect(notes(true, true)).toEqual([
      "The dollar goals take more than the pool, so the percent goals get $0.",
      "The percent goals add up to more than 100%, so each one's share is scaled down to fit.",
    ]);
  });
});

describe("glide path names", () => {
  it("name the three built-in glide paths by what they hold, by stored key", () => {
    expect(SIMULATION_PRESET_LABELS).toEqual({
      aggressive: "More stocks",
      default: "Balanced",
      conservative: "Fewer stocks",
      moneyGuy: "Money Guy",
      custom: "Custom",
      typedRates: "Your rates by age",
    });
  });

  it("add the stock share now, rounded, when the mix's data gives one", () => {
    expect(glidePathStocksText("default", 62.6)).toBe(
      "Balanced · 63% stocks now",
    );
    expect(glidePathStocksText("custom", 0)).toBe("Custom · 0% stocks now");
    expect(glidePathStocksText("aggressive", null)).toBe("More stocks");
  });

  it("name Money Guy alone, with no stock share and no mix", () => {
    expect(glidePathStocksText("moneyGuy", 83.2)).toBe("Money Guy");
    expect(glidePathMixName("Money Guy", "moneyGuy")).toBe("Money Guy");
    expect(strategyRunNote("Money Guy", "moneyGuy")).toBe(
      "Success and stability use Money Guy, as the Simulation does.",
    );
    expect(strategyRunNote("Balanced", "default")).toBe(
      "Success and stability use the Balanced mix, the one the Simulation runs on.",
    );
    expect(SIMULATION_BAR_LABELS.mix("Money Guy", "moneyGuy")).toBe(
      "Money Guy",
    );
    expect(SIMULATION_BAR_LABELS.mix("Balanced", "default")).toBe(
      "Balanced mix",
    );
  });
});

describe("glidePathDescription", () => {
  it("says only that a glide path is a mix, for a system glide path and Custom alike", () => {
    expect(glidePathDescription("default")).toBe(
      "Balanced glide path: a mix of asset classes by age.",
    );
    expect(glidePathDescription("custom")).toBe(
      "Custom glide path: a mix of asset classes by age.",
    );
  });

  it("Money Guy is named alone, and its description says what sets its rate and whose swings it has", () => {
    expect(glidePathName("moneyGuy")).toBe("Money Guy");
    expect(glidePathDescription("moneyGuy")).toBe(
      "On Money Guy, the plan grows at the rate Money Guy publishes for the primary person's age today, and at 5.5% from the year they turn 65, with Balanced's swings. The change at 65 is Ledgr's own step: Money Guy publishes one rate by the age you start, not a rate for each later year.",
    );
    expect(glidePathName("typedRates")).toBe("Your rates by age");
    expect(glidePathStocksText("typedRates", 83.2)).toBe("Your rates by age");
    const tip = (preset: "default" | "moneyGuy" | "typedRates") =>
      blendedReturnRow({ preset, blendedMedianRate: 0.07 }).tip;
    expect(tip("moneyGuy")).toContain("Centred on Money Guy's rates");
    expect(tip("typedRates")).toContain("Centred on your rates by age");
    expect(tip("default")).not.toContain("Centred on");
    expect(YOUR_RATE_NOTE).toContain("swing around the same rate");
  });
});
