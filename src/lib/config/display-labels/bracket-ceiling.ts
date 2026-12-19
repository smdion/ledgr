// The Profile settings band's Bracket Ceiling tip, apart from the display-labels index so the
// pages without the band don't bundle it.

/** What the Bracket Ceiling does, by the conversion rates saved beside it. */
export function ceilingTip(saved: {
  rothConversionTarget?: string | null;
  rmdSmoothingEnabled: boolean;
  rmdSmoothingMaxBracketTarget?: string | null;
}): string {
  const conversions =
    saved.rothConversionTarget == null
      ? "Also governs Roth conversions, since you haven't set their own target bracket. Same setting as the Bracket Ceiling"
      : saved.rmdSmoothingEnabled && saved.rmdSmoothingMaxBracketTarget == null
        ? "Roth conversions use their own target bracket, and RMD smoothing can raise them up to this one. All are"
        : "Roth conversions use their own target bracket, not this. Both are";
  return `Fill traditional (pre-tax) withdrawals up to this bracket, then use Roth for the rest. Keeps taxable income in cheaper brackets. ${conversions} on Profiles → Retirement, under Taxes in Retirement.`;
}
