/** Three real runs of a Simulation, drawn and given beside its band: one ending near the bottom
 *  tenth, the one ending in the middle and one near the top tenth, never the best or worst run. */

/** A value of each example run: trial indices, the runs' balances in a year, or their colors. */
export type ExampleRuns<T = number> = { low: T; middle: T; high: T };

/** Fewer trials than this give no example runs: too few for a 10% and a 90% pick to mean much. */
const MIN_TRIALS = 10;

/** The example runs' trial indices, ranked by end balance in today's dollars (ties by trial
 *  order); null with fewer than MIN_TRIALS trials. */
export function exampleRunTrials(
  endBalancesToday: readonly number[],
): ExampleRuns | null {
  const count = endBalancesToday.length;
  if (count < MIN_TRIALS) return null;
  const ranked = endBalancesToday
    .map((_, trial) => trial)
    .sort((a, b) => endBalancesToday[a]! - endBalancesToday[b]! || a - b);
  const at = (share: number) => ranked[Math.round(share * (count - 1))]!;
  return { low: at(0.1), middle: at(0.5), high: at(0.9) };
}

/** The example runs' balances in one year, from that year's balance of every trial. */
export function exampleRunBalances(
  trials: ExampleRuns,
  balances: readonly number[],
): ExampleRuns {
  return {
    low: balances[trials.low]!,
    middle: balances[trials.middle]!,
    high: balances[trials.high]!,
  };
}
