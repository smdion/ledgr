/**
 * Format a decimal as a percentage string (e.g., 0.2189 → "21.89%").
 */
export function formatPercent(value: number, decimals = 0): string {
  return `${(value * 100).toFixed(decimals)}%`;
}

/** A projected year's return as its tooltips say it: what the year grows by and, when that is a
 *  part year's share, the yearly rate too. */
export function returnText(year: {
  returnRate: number;
  annualizedReturnRate: number;
}): string {
  const text = `${formatPercent(year.returnRate, 1)} return`;
  return year.returnRate === year.annualizedReturnRate
    ? text
    : `${text} (${formatPercent(year.annualizedReturnRate, 1)} annual)`;
}

/** A share as a percent with at most two decimals and no trailing zeros (0.0325 → "3.25%",
 *  0.04 → "4%"): a typed rate or a case's rate, shown as written. */
export function formatTrimmedPercent(value: number): string {
  return `${Number((value * 100).toFixed(2))}%`;
}

/** A gap between two shares, in percentage points to one decimal ("30.0 pts", "+30.0 pts" signed):
 *  the one way every page and the chat write how far a share is from its target. */
export function formatPoints(gap: number, signed = false): string {
  const sign = signed ? (gap > 0 ? "+" : gap < 0 ? "-" : "") : "";
  return `${sign}${Math.abs(gap * 100).toFixed(1)} pts`;
}

/** A success rate in whole percent points, rounded down, so a rate below the bar never prints as it. */
export function successPercentPoints(rate: number): number {
  return Math.floor(rate * 100 + 1e-9);
}

/** A share in percent points to `decimals` places, half up. The nudge rounds a product a
 *  float step under .5 up, as written: 0.145 × 100 is 14.499999999999998, read as 15. */
export function roundedPercentPoints(value: number, decimals: number): number {
  const scale = 100 * 10 ** decimals;
  return Math.round(value * scale + Number.EPSILON * scale) / 10 ** decimals;
}

/** A success rate as a whole percent (`successPercentPoints`). */
export function formatSuccessPercent(rate: number): string {
  return formatPercent(successPercentPoints(rate) / 100, 0);
}
