// The Bracket Ceiling tip, apart from the display-labels index so the pages without the band
// don't bundle it.
import {
  WITHDRAWAL_ROUTING_MODE_LABELS,
  runningRoutingMode,
  type WithdrawalRoutingMode,
} from "@/lib/config/withdrawal-routing";

/** The saved settings the tip reads. */
type CeilingTipSettings = {
  /** As stored: a mode this version doesn't know is worded as the default (`runningRoutingMode`). */
  withdrawalRoutingMode: string;
  enableRothConversions: boolean;
  rothConversionTarget?: string | null;
};

/** What the ceiling does to a year's draws in each routing mode (`withdrawal-routing/index.ts`). */
function drawsSentence(mode: WithdrawalRoutingMode): string {
  if (mode === "bracket_filling")
    return "Pre-tax (Traditional) draws fill your taxable income up to the top of this bracket first. The rest comes from Roth, HSA or brokerage, whichever costs less tax. More pre-tax is drawn only when nothing else is left.";
  return `Your withdrawal routing (${WITHDRAWAL_ROUTING_MODE_LABELS[mode]}) doesn't use this for draws.`;
}

/** What the ceiling does to Roth conversions, or null when it does nothing to them. A saved rate of
 *  0 stops every conversion (`conversionOff`); with no rate, they fill to the ceiling. */
function conversionsSentence(saved: CeilingTipSettings): string | null {
  const stored = saved.rothConversionTarget;
  if (!saved.enableRothConversions || (stored != null && Number(stored) === 0))
    return null;
  return stored == null
    ? "Roth conversions also fill up to this bracket."
    : "Roth conversions have their own bracket.";
}

/** What the Bracket Ceiling does under the saved routing and conversions: the Taxes in
 *  Retirement section's tip, beside the setting itself. */
export function ceilingEffectTip(saved: CeilingTipSettings): string {
  const mode = runningRoutingMode(saved.withdrawalRoutingMode);
  return [drawsSentence(mode), conversionsSentence(saved)]
    .filter((s) => s != null)
    .join(" ");
}

/** The Profile panel's Bracket Ceiling tip: what it does, and where it is set. */
export const ceilingTip = (saved: CeilingTipSettings) =>
  `${ceilingEffectTip(saved)} Set on Profiles → Retirement, under Taxes in Retirement.`;
