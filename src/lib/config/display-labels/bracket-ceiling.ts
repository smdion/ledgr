// The Bracket Ceiling tip, apart from the display-labels index so the pages without the band
// don't bundle it.
import {
  DEFAULT_WITHDRAWAL_ROUTING_MODE,
  WITHDRAWAL_ROUTING_MODE_LABELS,
  knownRoutingMode,
  type WithdrawalRoutingMode,
} from "@/lib/config/withdrawal-routing";

/** The saved settings the tip reads. */
type CeilingTipSettings = {
  /** As stored: a mode this version doesn't know runs as the default (`readStoredRoutingMode`). */
  withdrawalRoutingMode: string;
  /** Waterfall's switch, as read (`storedRothOverlay`). */
  rothBracketOverlay: boolean;
  enableRothConversions: boolean;
  rothConversionTarget?: string | null;
  rmdSmoothingEnabled: boolean;
  rmdSmoothingMaxBracketTarget?: string | null;
};

/** What the ceiling does to a year's draws in each routing mode (`withdrawal-routing/index.ts`). */
function drawsSentence(
  mode: WithdrawalRoutingMode,
  rothBracketOverlay: boolean,
): string {
  if (mode === "bracket_filling")
    return "Pre-tax (Traditional) draws fill your taxable income up to the top of this bracket first. The rest comes from Roth, HSA or brokerage, whichever costs less tax. More pre-tax is drawn only when nothing else is left.";
  // The overlay also replaces the household's order with the default one (roth-bracket-overlay.ts).
  if (mode === "waterfall" && rothBracketOverlay)
    return "Waterfall stops pre-tax (Traditional) draws at the top of this bracket, and draws accounts in the default order, not your Withdrawal Order. More pre-tax is drawn only when nothing else is left.";
  return `Your withdrawal routing (${WITHDRAWAL_ROUTING_MODE_LABELS[mode]}) doesn't use this for draws.`;
}

/** What the ceiling does to Roth conversions, or null when it does nothing to them. A saved rate of
 *  0 stops every conversion (`conversionOff`); with no rate, they fill to the ceiling. Smoothing
 *  converts up to the higher of that and its own ceiling, the switch off too (`conversionRoomFor`). */
function conversionsSentence(
  saved: CeilingTipSettings,
  ceiling: number,
): string | null {
  const stored = saved.rothConversionTarget;
  const rate = stored == null ? null : Number(stored);
  if (rate === 0) return null;
  const smoothingCeiling = saved.rmdSmoothingMaxBracketTarget;
  const smoothingTop = Math.max(
    rate ?? ceiling,
    smoothingCeiling == null ? ceiling : Number(smoothingCeiling),
  );
  const smoothingReaches =
    saved.rmdSmoothingEnabled && smoothingTop === ceiling;
  if (!saved.enableRothConversions)
    return smoothingReaches
      ? "RMD smoothing can convert up to this bracket."
      : null;
  if (rate == null) return "Roth conversions also fill up to this bracket.";
  return smoothingReaches && rate < ceiling
    ? "Roth conversions have their own bracket. RMD smoothing can raise them to this one."
    : "Roth conversions have their own bracket.";
}

/** What the Bracket Ceiling (`ceiling`, its rate as read: `rothTargetOf`) does under the saved
 *  routing and conversions: the Taxes in Retirement section's tip, beside the setting itself. */
export function ceilingEffectTip(
  saved: CeilingTipSettings,
  ceiling: number,
): string {
  const mode =
    knownRoutingMode(saved.withdrawalRoutingMode) ??
    DEFAULT_WITHDRAWAL_ROUTING_MODE;
  return [
    drawsSentence(mode, saved.rothBracketOverlay),
    conversionsSentence(saved, ceiling),
  ]
    .filter((s) => s != null)
    .join(" ");
}

/** The Profile panel's Bracket Ceiling tip: what it does, and where it is set. */
export const ceilingTip = (saved: CeilingTipSettings, ceiling: number) =>
  `${ceilingEffectTip(saved, ceiling)} Set on Profiles → Retirement, under Taxes in Retirement.`;
