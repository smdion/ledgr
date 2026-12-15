/** What a Retirement Profile grows at: the household's return % table ("table", the default),
 *  or the glide path's own median compounding rate under the asset-class returns ("mix"). */
export const GROWTH_CHOICES = ["table", "mix"] as const;
export type GrowthChoice = (typeof GROWTH_CHOICES)[number];

/** The choice a profile holds when none is stored. */
export const DEFAULT_GROWTH_CHOICE: GrowthChoice = "table";
