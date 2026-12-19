/** The values the stored `retirement_profiles.growth` column holds. No figure reads it: the
 *  Fixed-return plan always grows at the growth rate table and the Simulation draws from the
 *  glide path. A restore still checks the column against this set. */
export const GROWTH_CHOICES = ["table", "mix"] as const;
export type GrowthChoice = (typeof GROWTH_CHOICES)[number];

/** Where the fixed rates come from: the shipped rule along the plan's retirement age, while the
 *  return % table is empty, or the table someone typed. */
export const GROWTH_RATE_SOURCES = ["rule", "table"] as const;
export type GrowthRateSource = (typeof GROWTH_RATE_SOURCES)[number];

/** What a typical Simulation run grows at: the mix's own returns, or one of the fixed rates'
 *  sources. */
export type SimulationGrowth = "mix" | GrowthRateSource;
