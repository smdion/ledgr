/**
 * What a profile's growth model says about itself: whether its glide path can be used, and the
 * growth rates in effect. The server loads the rows (`services/simulation/growth-model.ts`);
 * this reads them, so every screen and reader takes one answer.
 */
import type {
  GrowthChoice,
  GrowthRateSource,
} from "@/lib/constants/growth-choice";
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
  source: GrowthChoice;
  /** Where the fixed rates come from: the shipped rule or the typed table. */
  rateSource: GrowthRateSource;
  /** `step`: the table's breakpoints; `perAge`: one rate a year (the mix). */
  shape: "step" | "perAge";
  /** Both choices' rate at the plan's current age (null: that choice has none). */
  now: { table: string | null; mix: string | null };
  points: GrowthRatePoint[];
};

const RATE_DECIMALS = 6;
const rateText = (rate: number) => rate.toFixed(RATE_DECIMALS);

/**
 * The growth rates in effect and what the other choice would give today. `mixRates` is null
 * when the mix can't be used (`mixIssue` is not "none", or the classes can't draw returns).
 * `table` is the fixed rates' line: the typed table, or the rule's line for the plan.
 */
export function growthRatesView(args: {
  growth: GrowthChoice;
  rateSource: GrowthRateSource;
  table: readonly { age: number; rate: number }[];
  mixRates: readonly { label: string; rate: number }[] | null;
  currentAge: number;
}): GrowthRatesView {
  const { growth, rateSource, table, mixRates, currentAge } = args;
  const tableNow = returnRateAtAge(
    table.map((r) => [r.age, r.rate] as const),
    currentAge,
  );
  const mixNow = mixRates?.[0]?.rate ?? null;
  const now = {
    table: tableNow === null ? null : rateText(tableNow),
    mix: mixNow === null ? null : rateText(mixNow),
  };
  if (growth === "table")
    return {
      source: growth,
      rateSource,
      shape: "step",
      now,
      points: [...table]
        .sort((a, b) => a.age - b.age)
        .map((r) => ({ age: r.age, rate: rateText(r.rate) })),
    };
  const startAge = Math.floor(currentAge);
  return {
    source: growth,
    rateSource,
    shape: "perAge",
    now,
    points: (mixRates ?? []).map((r, i) => ({
      age: startAge + i,
      rate: rateText(r.rate),
    })),
  };
}
