/** The values the stored `retirement_profiles.growth` column holds. No figure reads it: a profile's
 *  one growth choice is `growth_choice`. A restore still checks the column against this set. */
export const GROWTH_CHOICES = ["table", "mix"] as const;
export type GrowthChoice = (typeof GROWTH_CHOICES)[number];
