// The Expenses summary's Left Over band: the share of net income left after
// spending, and the word shown beside its colour.

export type LeftOverBand = "strong" | "thin" | "short";

/** The band a share of net income left over falls in: 20% and up, 10% and up, below. */
export function leftOverBand(share: number): LeftOverBand {
  if (share >= 0.2) return "strong";
  return share >= 0.1 ? "thin" : "short";
}

/** The word beside the Left Over share, so the colour is never its only signal. */
export const LEFT_OVER_BAND_WORD: Record<LeftOverBand, string> = {
  strong: "Strong",
  thin: "Thin",
  short: "Short",
};
