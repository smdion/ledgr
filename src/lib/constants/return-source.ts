/** The values the stored `retirement_profiles.return_source` column holds: market history (the
 *  shipped rows) or Vanguard's forecast. No figure reads it; a restore checks it against this set. */
export const RETURN_SOURCES = ["history", "forecast"] as const;
export type ReturnSource = (typeof RETURN_SOURCES)[number];
