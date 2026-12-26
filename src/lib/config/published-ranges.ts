// The ranges institutions publish for each class, as Methodology → Validation shows them.
import type { ForecastClass } from "./class-forecasts";

/** A class's published ranges, as fractions: the return compounded, including about 2%
 *  inflation, and the yearly volatility. `sources` names who published them. */
type PublishedRange = {
  assetClass: ForecastClass;
  return: { min: number; max: number };
  volatility: { min: number; max: number };
  sources: string;
};

export const PUBLISHED_RANGES: readonly PublishedRange[] = [
  {
    assetClass: "US Equities",
    return: { min: 0.04, max: 0.12 },
    volatility: { min: 0.12, max: 0.2 },
    sources: "Damodaran (1928–2025), Vanguard VCMM",
  },
  {
    assetClass: "International Equities",
    return: { min: 0.04, max: 0.09 },
    volatility: { min: 0.14, max: 0.22 },
    sources: "MSCI EAFE, Morningstar",
  },
  {
    assetClass: "US Bonds",
    return: { min: 0.02, max: 0.06 },
    volatility: { min: 0.03, max: 0.08 },
    sources: "Bloomberg US Agg",
  },
  {
    assetClass: "TIPS",
    return: { min: 0.01, max: 0.04 },
    volatility: { min: 0.02, max: 0.06 },
    sources: "Barclays TIPS Index",
  },
  {
    assetClass: "Cash",
    return: { min: 0.005, max: 0.04 },
    volatility: { min: 0.005, max: 0.02 },
    sources: "3-month T-bill",
  },
];
