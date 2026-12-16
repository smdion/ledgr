/**
 * Where Projection Health's stress rows move a plan's own growth rates
 * (docs/CALCULATIONS.md SIM-20 names the sources).
 */

/** Projection Health's stress rows move the profile's growth rate this far (0.02 = 2 points):
 *  "Weak markets" below it, "Strong markets" above. */
export const STRESS_GROWTH_SHIFT = 0.02;
