/** What an amount raised once a year, such as the Retirement budget, buys in a later year, in
 *  today's dollars. */

/** The budget's buying power `years` after its first retirement year, as a share of that year's:
 *  each year keeps (1 + raise) / (1 + inflation) of the year before's. The same holds for any
 *  amount raised once a year, so 1 year less 1 is a salary raise after inflation. */
export function budgetBuyingPower(
  raise: number,
  inflation: number,
  years: number,
): number {
  return Math.pow((1 + raise) / (1 + inflation), years);
}
