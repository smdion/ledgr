/**
 * What a profile's growth model says about itself: whether its glide path can be used, and the
 * growth rates in effect. The server loads the rows (`services/simulation/growth-model.ts`);
 * this reads them, so every screen and reader takes one answer.
 */
import type { GrowthRateSource } from "@/lib/constants/growth-choice";
import { GLIDE_PATH_WEIGHT_TOLERANCE } from "./monte-carlo";
import { returnRateAtAge } from "./return-rate-breakpoints";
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
  /** At the plan's current age: the Fixed-return plan's rate and the mix's median rate, which
   *  the Simulation draws around (null: none). */
  now: { table: string | null; mix: string | null };
  /** The Fixed-return plan's breakpoints, in age order. */
  points: GrowthRatePoint[];
};

const RATE_DECIMALS = 6;
const rateText = (rate: number) => rate.toFixed(RATE_DECIMALS);

/**
 * The fixed rates and both rates today. `mixRates` is null when the mix can't be used
 * (`mixIssue` is not "none", or the classes can't draw returns). `table` is the fixed rates'
 * line: the typed table, or the rule's line for the plan.
 */
export function growthRatesView(args: {
  rateSource: GrowthRateSource;
  table: readonly { age: number; rate: number }[];
  mixRates: readonly { label: string; rate: number }[] | null;
  currentAge: number;
}): GrowthRatesView {
  const { rateSource, table, mixRates, currentAge } = args;
  const tableNow = returnRateAtAge(
    table.map((r) => [r.age, r.rate] as const),
    currentAge,
  );
  const mixNow = mixRates?.[0]?.rate ?? null;
  return {
    rateSource,
    now: {
      table: tableNow === null ? null : rateText(tableNow),
      mix: mixNow === null ? null : rateText(mixNow),
    },
    points: [...table]
      .sort((a, b) => a.age - b.age)
      .map((r) => ({ age: r.age, rate: rateText(r.rate) })),
  };
}
