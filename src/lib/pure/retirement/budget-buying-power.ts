/** What a raise strategy's Retirement budget buys in a later year, in today's dollars. */

/** The budget's buying power `years` after its first retirement year, as a share of that year's:
 *  the budget grows by the spending raise each year while today's dollars deflate by inflation,
 *  so each year keeps (1 + raise) / (1 + inflation) of the year before's. */
export function budgetBuyingPower(
  raise: number,
  inflation: number,
  years: number,
): number {
  return Math.pow((1 + raise) / (1 + inflation), years);
}
