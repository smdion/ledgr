// The built-in mixes' shapes as reference-data/simulation-presets.json holds them. No imports: the
// image's migrator reads the same file.

/** Where a published figure comes from, as the screens name and link it. */
export type MixSource = {
  publisher: string;
  /** The fund series, the forecast or the rule. */
  product: string;
  document: string;
  /** The document's date as printed ("January 28, 2026", or a year). */
  date: string;
  url: string | null;
  /** What Ledgr read off a chart or filled in itself; null when nothing. */
  note: string | null;
};

/** A published line of a mix's shares of stocks and of TIPS. */
export type PublishedPath = {
  /** What a point's `at` counts: years before retirement (negative after it), or age. */
  clock: "yearsToRetirement" | "age";
  /** In `at` order. */
  points: { at: number; stocks: number; tips: number }[];
  /** The asset classes stocks and ordinary bonds are split between; each split adds to 1. */
  stockSplit: Record<string, number>;
  bondSplit: Record<string, number>;
  tipsClass: string;
  /** The preset key of the mix this one never holds more stocks than, at the same age. */
  atMost?: string;
};

export type BuiltInMix = {
  /** The preset key. */
  preset: string;
  source: MixSource;
  /** The published mix in a few words, for "Go back to …". */
  shortName: string;
  path: PublishedPath;
};
