import { geometricMean } from "./random";
import { shownReturnStats } from "./shown-return";

/** The rate a typical run compounds at from `fromAge` to `toAge` inclusive: each age's rate as
 *  the card shows it for today (`geometricMean` of `shownReturnStats`), every year counting the
 *  same. A centred run gives each age its own centre rate. */
export function lifetimeMedianRate(
  args: Omit<Parameters<typeof shownReturnStats>[0], "age"> & {
    fromAge: number;
    toAge: number;
  },
): number {
  const { fromAge, toAge, ...stats } = args;
  // A plan that has ended counts its last year only.
  const years = Math.max(toAge - fromAge + 1, 1);
  let growth = 1;
  for (let year = 0; year < years; year++) {
    const shown = shownReturnStats({ ...stats, age: fromAge + year });
    growth *= 1 + geometricMean(shown.expectedReturn, shown.volatility);
  }
  return growth ** (1 / years) - 1;
}
