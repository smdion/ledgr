// Each class's growth above inflation and its yearly swing, worked out by Ledgr from public market
// history (the series and joins of the correlations, class-correlations.ts). The figures are the
// ones reference-data/simulation-presets.json seeds; a test holds the two equal.
import type { ForecastClass } from "./class-forecasts";
import type { MixSource } from "./published-mix";

/** The years of market history the figures are worked out from. */
export const HISTORY_FIRST_YEAR = 1961;
export const HISTORY_LAST_YEAR = 2026;

/** The source a stored class holds when its figures are these. */
export const CLASS_HISTORY_SOURCE = `Ledgr, from public market history, ${HISTORY_FIRST_YEAR} to ${HISTORY_LAST_YEAR}`;

/** The shipped classes' source as the pages state it. */
export const CLASS_HISTORY_MIX_SOURCE: MixSource = {
  publisher: "Ledgr",
  product: `market history, ${HISTORY_FIRST_YEAR} to ${HISTORY_LAST_YEAR}`,
  document: "Ledgr's own calculation from public market data",
  date: String(HISTORY_LAST_YEAR),
  url: null,
  note: "Growth above inflation; your plan's inflation goes on top.",
};

/** Each class's compounded yearly growth above US consumer prices, and the standard deviation of
 *  its 12-month return above them, as fractions. */
export const CLASS_HISTORY: Record<
  ForecastClass,
  { compounded: number; volatility: number }
> = {
  "US Equities": { compounded: 0.066, volatility: 0.167 },
  "International Equities": { compounded: 0.024, volatility: 0.176 },
  "US Bonds": { compounded: 0.024, volatility: 0.088 },
  "International Bonds": { compounded: 0.016, volatility: 0.055 },
  TIPS: { compounded: 0.017, volatility: 0.079 },
  Cash: { compounded: 0.006, volatility: 0.025 },
};
