/**
 * Where Projection Health's stress rows move a plan's own growth rates, and where it flags a
 * salary raise (docs/CALCULATIONS.md SIM-20 names the sources).
 */

/** A salary raise above this a year after the plan's inflation is flagged (0.02 = 2%). */
export const ROSY_REAL_SALARY_GROWTH_ABOVE = 0.02;

/** Projection Health's stress rows move the profile's growth rate this far (0.02 = 2 points):
 *  "Weak markets" below it, "Strong markets" above. */
export const STRESS_GROWTH_SHIFT = 0.02;
