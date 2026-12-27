/** The most money that still fits a limit, found by halving. */

const HALVINGS = 60;

/** Largest x in [0, hi] with fits(x), for fits true→false as x grows (fits(0) holds). `near`: where
 *  the answer is if nothing else moves with x. It only saves tests, never changes the answer: a
 *  halving is tried only when the tests on each side of `near` don't settle it. */
export function largestFit(
  hi: number,
  fits: (x: number) => boolean,
  near?: number,
): number {
  if (fits(hi)) return hi;
  let fitsTo = 0;
  let failsFrom = hi;
  if (near !== undefined) {
    // Wider than the rounding error of the sums `fits` compares.
    const slack = 64 * Number.EPSILON * hi;
    if (near - slack > 0 && fits(near - slack)) fitsTo = near - slack;
    if (near + slack < hi && !fits(near + slack)) failsFrom = near + slack;
  }
  let lo = 0;
  let top = hi;
  for (let k = 0; k < HALVINGS; k++) {
    const mid = (lo + top) / 2;
    if (mid === lo || mid === top) break;
    if (mid <= fitsTo || (mid < failsFrom && fits(mid))) lo = mid;
    else top = mid;
  }
  return lo;
}
