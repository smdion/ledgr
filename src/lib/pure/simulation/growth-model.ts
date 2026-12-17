/**
 * What a profile's growth model says about itself: whether its glide path can be used, and the
 * growth rates in effect. The server loads the rows (`services/simulation/growth-model.ts`);
 * this reads them, so every screen and reader takes one answer.
 */
import type { GrowthRateSource } from "@/lib/constants/growth-choice";
import { GLIDE_PATH_WEIGHT_TOLERANCE } from "./monte-carlo";
import type { GlidePathEntry } from "./random";

/** What is wrong with a mix: `no_rows` (none stored), `gone_class` (a row names a class that is
 *  not active), `off_100` (an age's active shares don't add to 100%). */
export type MixIssue = "none" | "no_rows" | "off_100" | "gone_class";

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

/** One growth rate point as the wire carries it: a yearly rate as a decimal string. */
export type GrowthRatePoint = { age: number; rate: string };

export type GrowthRatesView = {
  /** Where the fixed rates come from: the shipped rule or the typed table. */
  rateSource: GrowthRateSource;
  /** The Fixed-return plan's breakpoints, in age order. */
  points: GrowthRatePoint[];
};

const RATE_DECIMALS = 6;
const rateText = (rate: number) => rate.toFixed(RATE_DECIMALS);

/** The fixed rates as the screens read them. `table` is the fixed rates' line: the typed
 *  table, or the rule's line for the plan. */
export function growthRatesView(args: {
  rateSource: GrowthRateSource;
  table: readonly { age: number; rate: number }[];
}): GrowthRatesView {
  const { rateSource, table } = args;
  return {
    rateSource,
    points: [...table]
      .sort((a, b) => a.age - b.age)
      .map((r) => ({ age: r.age, rate: rateText(r.rate) })),
  };
}
