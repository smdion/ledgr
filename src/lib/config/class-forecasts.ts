// The forecast the shipped asset class figures come from, as the pages state it. The figures are
// the ones reference-data/simulation-presets.json seeds; a test holds the two equal.
import type { MixSource } from "./published-mix";

export const CLASS_FORECAST_SOURCE: MixSource = {
  publisher: "Vanguard",
  product: "30-year forecasts (Vanguard Capital Markets Model)",
  document: "Vanguard's forecasts of asset class performance",
  date: "October 31, 2026",
  url: "https://corporate.vanguard.com/content/corporatesite/us/en/corp/vemo/vemo-return-forecasts.html",
  note: "They assume 2.0% inflation; your plan keeps its own rate. How the classes move together is Ledgr's own estimate.",
};

/** Each class's 50th percentile return (compounded) and median volatility, as fractions, and
 *  Vanguard's name for the class. */
export const CLASS_FORECASTS = {
  "US Equities": {
    compounded: 0.06,
    volatility: 0.168,
    publishedAs: "U.S. equities",
  },
  "International Equities": {
    compounded: 0.073,
    volatility: 0.207,
    publishedAs: "Global ex-U.S. equities",
  },
  "US Bonds": {
    compounded: 0.048,
    volatility: 0.064,
    publishedAs: "U.S. aggregate bonds",
  },
  "International Bonds": {
    compounded: 0.044,
    volatility: 0.054,
    publishedAs: "Global ex-U.S. bonds (hedged)",
  },
  TIPS: { compounded: 0.037, volatility: 0.051, publishedAs: "U.S. TIPS" },
  Cash: { compounded: 0.033, volatility: 0.015, publishedAs: "U.S. cash" },
} as const;
export type ForecastClass = keyof typeof CLASS_FORECASTS;
