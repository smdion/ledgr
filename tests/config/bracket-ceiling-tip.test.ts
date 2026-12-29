/** The Bracket Ceiling tip says what the ceiling does under the saved routing and conversions. */
import { describe, it, expect } from "vitest";
import {
  ceilingEffectTip,
  ceilingTip,
} from "@/lib/config/display-labels/bracket-ceiling";

const FILLING =
  "Pre-tax (Traditional) draws fill your taxable income up to the top of this bracket first. The rest comes from Roth, HSA or brokerage, whichever costs less tax. More pre-tax is drawn only when nothing else is left.";
const OVERLAY =
  "Waterfall stops pre-tax (Traditional) draws at the top of this bracket, and draws accounts in the default order, not your Withdrawal Order. More pre-tax is drawn only when nothing else is left.";
const WHERE = "Set on Profiles → Retirement, under Taxes in Retirement.";
/** The Bracket Ceiling's rate, as `rothTargetOf` reads it. */
const CEILING = 0.22;

const saved = (
  over: Partial<Parameters<typeof ceilingTip>[0]> = {},
): Parameters<typeof ceilingTip>[0] => ({
  withdrawalRoutingMode: "bracket_filling",
  rothBracketOverlay: false,
  enableRothConversions: false,
  rothConversionTarget: null,
  rmdSmoothingEnabled: false,
  rmdSmoothingMaxBracketTarget: null,
  ...over,
});

describe("the Bracket Ceiling tip's draws, by routing mode", () => {
  it.each([
    ["Bracket Filling", saved(), FILLING],
    [
      "Bracket Filling ignores the overlay",
      saved({ rothBracketOverlay: true }),
      FILLING,
    ],
    [
      "Waterfall, overlay on",
      saved({ withdrawalRoutingMode: "waterfall", rothBracketOverlay: true }),
      OVERLAY,
    ],
    [
      "Waterfall, overlay off",
      saved({ withdrawalRoutingMode: "waterfall" }),
      "Your withdrawal routing (Waterfall) doesn't use this for draws.",
    ],
    [
      "Percentage, overlay on",
      saved({ withdrawalRoutingMode: "percentage", rothBracketOverlay: true }),
      "Your withdrawal routing (Percentage) doesn't use this for draws.",
    ],
    [
      "a mode this version doesn't know runs as the default",
      saved({ withdrawalRoutingMode: "newer_mode" }),
      FILLING,
    ],
  ])("%s", (_case, settings, draws) => {
    expect(ceilingTip(settings, CEILING)).toBe(`${draws} ${WHERE}`);
  });
});

describe("the Bracket Ceiling tip's Roth conversions", () => {
  it.each([
    ["off: no sentence", saved({ rothConversionTarget: "0.24" }), ""],
    [
      "off, smoothing follows the ceiling",
      saved({ rmdSmoothingEnabled: true }),
      " Required Withdrawal Smoothing can convert up to this bracket.",
    ],
    [
      "off, smoothing's own ceiling above this one",
      saved({
        rmdSmoothingEnabled: true,
        rmdSmoothingMaxBracketTarget: "0.32",
      }),
      "",
    ],
    [
      "off, smoothing's own ceiling below this one: smoothing stops at its own",
      saved({
        rmdSmoothingEnabled: true,
        rmdSmoothingMaxBracketTarget: "0.12",
      }),
      "",
    ],
    [
      "off, a higher rate still saved: smoothing still follows this one",
      saved({ rothConversionTarget: "0.24", rmdSmoothingEnabled: true }),
      " Required Withdrawal Smoothing can convert up to this bracket.",
    ],
    [
      "off, a lower rate still saved: smoothing still follows this one",
      saved({ rothConversionTarget: "0.12", rmdSmoothingEnabled: true }),
      " Required Withdrawal Smoothing can convert up to this bracket.",
    ],
    [
      "a rate of 0 stops smoothing's conversions too",
      saved({ rothConversionTarget: "0", rmdSmoothingEnabled: true }),
      "",
    ],
    [
      "on with a rate of 0: off, no sentence",
      saved({ enableRothConversions: true, rothConversionTarget: "0" }),
      "",
    ],
    [
      "on, no rate of their own",
      saved({ enableRothConversions: true }),
      " Roth conversions also fill up to this bracket.",
    ],
    [
      "on, a lower rate, smoothing follows the ceiling",
      saved({
        enableRothConversions: true,
        rothConversionTarget: "0.12",
        rmdSmoothingEnabled: true,
      }),
      " Roth conversions have their own bracket. Required Withdrawal Smoothing can raise them to this one.",
    ],
    [
      "on, a higher rate: smoothing tops out at the rate's bracket",
      saved({
        enableRothConversions: true,
        rothConversionTarget: "0.24",
        rmdSmoothingEnabled: true,
      }),
      " Roth conversions have their own bracket.",
    ],
    [
      "on, own rate, smoothing has its own ceiling",
      saved({
        enableRothConversions: true,
        rothConversionTarget: "0.24",
        rmdSmoothingEnabled: true,
        rmdSmoothingMaxBracketTarget: "0.32",
      }),
      " Roth conversions have their own bracket.",
    ],
    [
      "on, own rate, smoothing off",
      saved({ enableRothConversions: true, rothConversionTarget: "0.24" }),
      " Roth conversions have their own bracket.",
    ],
  ])("%s", (_case, settings, conversions) => {
    expect(ceilingEffectTip(settings, CEILING)).toBe(
      `${FILLING}${conversions}`,
    );
  });
});
