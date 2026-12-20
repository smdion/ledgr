// How the shipped asset classes move together, as the pages state it. The values are the ones
// reference-data/simulation-presets.json seeds; a test holds the two equal.
import type { ForecastClass } from "./class-forecasts";

/** The years of market history the correlations are worked out from. */
export const CORRELATION_YEARS = "1961 to 2026";

/** The source a stored pair holds when it is one of these, and when it is Ledgr's older estimate
 *  (any other is the household's own). */
export const CORRELATION_HISTORY_SOURCE = `Ledgr, from public market history, ${CORRELATION_YEARS}`;
export const CORRELATION_ESTIMATE_SOURCE = "Ledgr estimate, unsourced";

/** Each pair of classes and the correlation of their 12-month returns. */
export const CLASS_CORRELATIONS: readonly (readonly [
  ForecastClass,
  ForecastClass,
  number,
])[] = [
  ["US Equities", "International Equities", 0.75],
  ["US Equities", "US Bonds", 0.14],
  ["US Equities", "International Bonds", 0.11],
  ["US Equities", "TIPS", 0.34],
  ["US Equities", "Cash", 0.02],
  ["International Equities", "US Bonds", -0.08],
  ["International Equities", "International Bonds", -0.21],
  ["International Equities", "TIPS", 0.21],
  ["International Equities", "Cash", -0.09],
  ["US Bonds", "International Bonds", 0.68],
  ["US Bonds", "TIPS", 0.86],
  ["US Bonds", "Cash", 0.26],
  ["International Bonds", "TIPS", 0.49],
  ["International Bonds", "Cash", 0.48],
  ["TIPS", "Cash", 0.18],
];

/** Whose published data the correlations are worked out from, and for which classes. */
export const CORRELATION_DATA: readonly {
  publisher: string;
  data: string;
  url: string;
  /** Named where the publisher's terms ask for it. */
  licence?: { name: string; url: string };
}[] = [
  {
    publisher: "Federal Reserve Board",
    data: "US Treasury and TIPS yields (US bonds, TIPS)",
    url: "https://www.federalreserve.gov/data/nominal-yield-curve.htm",
  },
  {
    publisher: "Kenneth R. French",
    data: "stock market and one-month Treasury bill returns (US stocks, international stocks, cash)",
    url: "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/data_library.html",
  },
  {
    publisher: "Deutsche Bundesbank",
    data: "German government bond yields (international bonds)",
    url: "https://www.bundesbank.de/en/statistics",
  },
  {
    publisher: "Ministry of Finance, Japan",
    data: "Japanese government bond yields (international bonds)",
    url: "https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/index.htm",
    licence: {
      name: "Public Data License 1.0",
      url: "https://www.digital.go.jp/en/resources/open_data/public_data_license_v1.0",
    },
  },
  {
    publisher: "US Bureau of Labor Statistics",
    data: "consumer prices (TIPS)",
    url: "https://catalog.data.gov/dataset/consumer-price-index-cpi",
  },
];
