/**
 * Whether a profile's glide path can be used. The server loads the rows
 * (`services/simulation/growth-model.ts`); this reads them, so every screen and reader takes one
 * answer.
 */
import { GLIDE_PATH_WEIGHT_TOLERANCE } from "./monte-carlo";
import type { GlidePathEntry } from "./random";

/** What is wrong with a mix: `no_choice` (the profile's growth choice isn't made), `no_rows` (none
 *  stored), `gone_class` (a row names a class that is not active), `off_100` (an age's active
 *  shares don't add to 100%). */
export type MixIssue =
  "none" | "no_choice" | "no_rows" | "off_100" | "gone_class";

export function mixIssueOf(
  glidePath: readonly GlidePathEntry[],
  activeClassIds: ReadonlySet<number>,
): MixIssue {
  if (glidePath.length === 0) return "no_rows";
  const namesGoneClass = glidePath.some((entry) =>
    Object.keys(entry.allocations).some(
      (id) => !activeClassIds.has(Number(id)),
    ),
  );
  if (namesGoneClass) return "gone_class";
  const offHundred = glidePath.some((entry) => {
    const sum = Object.values(entry.allocations).reduce((s, w) => s + w, 0);
    return Math.abs(sum - 1) > GLIDE_PATH_WEIGHT_TOLERANCE;
  });
  return offHundred ? "off_100" : "none";
}
