import { toNumber } from "@/lib/utils/numbers";

/** The household's home as stored; null for a household with none. */
export type Home = { purchasePrice: string; estimatedValue: string | null };

/** Today's home market value: its estimated value, else its purchase price; $0 with no home. */
export function homeMarketValue(home: Home | null): number {
  return home ? toNumber(home.estimatedValue ?? home.purchasePrice) : 0;
}

/**
 * The home at cost basis: its purchase price plus the improvements to date, or $0 when its market
 * value is $0 or less. With no home entered the purchase price reads as $0.
 */
export function homeValueAtCostBasis(
  home: Pick<Home, "purchasePrice"> | null,
  marketValue: number,
  improvementsToDate: number,
): number {
  if (marketValue <= 0) return 0;
  return (home ? toNumber(home.purchasePrice) : 0) + improvementsToDate;
}
