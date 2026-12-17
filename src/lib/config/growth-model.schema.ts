// The wire shapes of the growth model's procedures. A client page imports TYPES only
// (`import type`), so it never bundles Zod. Shares are fractions (0.6 is 60%), rates decimal
// strings ("0.07"); a cleared field is no value and is refused, never read as 0.
import { z } from "zod/v4";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import {
  GROWTH_CHOICES,
  GROWTH_RATE_SOURCES,
} from "@/lib/constants/growth-choice";
import { zDecimal, zId, zInt4 } from "@/lib/utils/zod-fields";

/** A profile's pick: one of the three system glide paths or Custom. The stored keys are
 *  unchanged: `default` is shown as Balanced (labels: config/display-labels). */
export const glidePathKeySchema = z.enum(SIMULATION_PRESET_KEYS);
/** The three system glide paths: every pick but Custom. */
export const systemGlidePathKeySchema = glidePathKeySchema.exclude(["custom"]);
export const growthChoiceSchema = z.enum(GROWTH_CHOICES);
const growthRateSourceSchema = z.enum(GROWTH_RATE_SOURCES);

/** How far a row's shares may sit off 100%: the column keeps 6 decimals, so a third is stored
 *  as 0.333333 and three of them sum 1e-6 short. */
const GLIDE_PATH_SUM_TOLERANCE = 1e-4;
/** A yearly rate is a fraction: 0.07 for 7%. A whole percent typed by mistake is refused. */
const MAX_RATE = 0.5;

const ageSchema = zInt4.min(0).max(120);
const shareSchema = z.number().min(0).max(1);

/** A rate on input: a decimal fraction within bounds, at most 6 decimals as stored. */
const rateInputSchema = zDecimal.refine(
  (v) => Math.abs(Number(v)) <= MAX_RATE && /^-?\d*\.?\d{0,6}$/.test(v.trim()),
  { message: "Must be a fraction (0.07 for 7%) with at most 6 decimals" },
);

/** One age's mix on input: each asset class's share; the sum must be 100%. */
const glidePathRowSchema = z
  .object({
    age: ageSchema,
    allocations: z
      .array(z.object({ assetClassId: zId, share: shareSchema }))
      .min(1),
  })
  .superRefine((row, ctx) => {
    const ids = new Set(row.allocations.map((a) => a.assetClassId));
    if (ids.size !== row.allocations.length)
      ctx.addIssue({
        code: "custom",
        message: `Age ${row.age} lists an asset class twice`,
      });
    const sum = row.allocations.reduce((s, a) => s + a.share, 0);
    if (Math.abs(sum - 1) > GLIDE_PATH_SUM_TOLERANCE)
      ctx.addIssue({
        code: "custom",
        message: `Age ${row.age} adds up to ${Math.round(sum * 1000) / 10}%, not 100%`,
      });
  });

/** A whole glide path on input: one row per age, every row at 100%. The router also requires
 *  exactly the active asset classes in each row, so no share is left out as 0%. */
export const glidePathRowsSchema = z
  .array(glidePathRowSchema)
  .min(1)
  .superRefine((rows, ctx) => {
    if (new Set(rows.map((r) => r.age)).size !== rows.length)
      ctx.addIssue({ code: "custom", message: "Two rows share an age" });
  });

/** An asset class as an editor column. `isActive` is false for a class stored rows still
 *  name: the editor shows its column and a save drops it. */
const growthAssetClassSchema = z.object({
  id: zId,
  name: z.string(),
  isActive: z.boolean(),
});

/** A stored row as read: never refused, since stored data can be stale or off 100%. */
const storedRowSchema = z.object({
  age: z.number(),
  allocations: z.array(
    z.object({ assetClassId: z.number(), share: z.number() }),
  ),
});

/** What the server found wrong with a mix: `no_rows` (Custom has none), `off_100` (a row is
 *  off 100%), `gone_class` (a row names a deleted class). Read once, so no screen re-derives it. */
const mixIssueSchema = z.enum(["none", "no_rows", "off_100", "gone_class"]);

/** A stored rate as read, never refused. */
const storedRateSchema = z.object({ age: z.number(), rate: z.string() });

/** The rates Fixed rates and From your glide path give today, side by side. */
const growthNowSchema = z.object({
  table: z.string().nullable(),
  mix: z.string().nullable(),
});

// ── The profile's growth model ──

export const profileGrowthModelInputSchema = z.object({
  retirementProfileId: zId,
});

/** Output of growthModel.get and the profile writes. `rows` is the mix in effect; `customRows`
 *  are the profile's own saved rows (null: none). `rates.points` are `step` breakpoints (the
 *  table) or one `perAge` rate a year (the mix); `now` is at the plan's current age. */
export const profileGrowthModelSchema = z.object({
  retirementProfileId: zId,
  glidePath: glidePathKeySchema,
  growth: growthChoiceSchema,
  assetClasses: z.array(growthAssetClassSchema),
  rows: z.array(storedRowSchema),
  customRows: z.array(storedRowSchema).nullable(),
  mixIssue: mixIssueSchema,
  rates: z.object({
    source: growthChoiceSchema,
    rateSource: growthRateSourceSchema,
    shape: z.enum(["step", "perAge"]),
    now: growthNowSchema,
    points: z.array(storedRateSchema),
  }),
  /** A stored pick or growth choice this version can't read, each named: it reads as its
   *  default (Balanced, Fixed rates) and the screen says so. */
  notes: z.array(z.string()),
  revision: z.string(),
});
export type ProfileGrowthModel = z.infer<typeof profileGrowthModelSchema>;

/** Input of growthModel.setGlidePath. Custom is refused unless the profile has valid Custom
 *  rows; saveCustomGlidePath picks Custom itself. */
export const setGlidePathInputSchema = z.object({
  retirementProfileId: zId,
  glidePath: glidePathKeySchema,
});

export const setGrowthInputSchema = z.object({
  retirementProfileId: zId,
  growth: growthChoiceSchema,
});

/** Input of growthModel.saveCustomGlidePath: replaces the Custom rows and picks Custom in one
 *  transaction, so an edit always reaches the run. `expectedRevision` (from the read) refuses
 *  a stale tab with CONFLICT; a refused save keeps the saved rows. */
export const saveCustomGlidePathInputSchema = z.object({
  retirementProfileId: zId,
  rows: glidePathRowsSchema,
  expectedRevision: z.string().optional(),
});

// ── The three system glide paths ──

/** Output of systemGlidePaths.list, .save and .reset. `usedBy` counts the profiles on it;
 *  `isShipped` is true while its rows equal the shipped ones, which `shippedRows` holds. */
export const systemGlidePathSchema = z.object({
  key: systemGlidePathKeySchema,
  assetClasses: z.array(growthAssetClassSchema),
  rows: z.array(storedRowSchema),
  shippedRows: z.array(storedRowSchema),
  mixIssue: mixIssueSchema,
  usedBy: z.number().int().min(0),
  isShipped: z.boolean(),
  revision: z.string(),
});
export type SystemGlidePath = z.infer<typeof systemGlidePathSchema>;

/** Input of systemGlidePaths.save: edits every profile on the path. */
export const saveSystemGlidePathInputSchema = z.object({
  key: systemGlidePathKeySchema,
  rows: glidePathRowsSchema,
  expectedRevision: z.string().optional(),
});

/** Input of systemGlidePaths.reset: restores the shipped rows, refused when one names a
 *  class that was deleted. */
export const resetSystemGlidePathInputSchema = z.object({
  key: systemGlidePathKeySchema,
  expectedRevision: z.string().optional(),
});

// ── The fixed-rate table ("Growth rate") ──

/** Output of growthRates.get, .save and .reset. On "rule" (an empty table) `line` is the
 *  shipped rule's line for the active profile, retiring at `retirementAge` (null and an empty
 *  line without one); on "table" it is the typed rows. `usedBy` counts profiles on Fixed rates. */
export const growthRatesSchema = z.object({
  source: growthRateSourceSchema,
  line: z.array(storedRateSchema),
  retirementAge: z.number().int().nullable(),
  rule: z.object({
    name: z.string(),
    url: z.string(),
    startAge: z.number().int(),
    startRate: z.string(),
    endRate: z.string(),
  }),
  usedBy: z.number().int().min(0),
  revision: z.string(),
});
export type GrowthRates = z.infer<typeof growthRatesSchema>;

/** Input of growthRates.save: replaces the table; one row at least, so Fixed rates always
 *  has a rate. The server collapses a row that repeats the one before it. */
export const saveGrowthRatesInputSchema = z.object({
  rows: z
    .array(z.object({ age: ageSchema, rate: rateInputSchema }))
    .min(1)
    .superRefine((rows, ctx) => {
      if (new Set(rows.map((r) => r.age)).size !== rows.length)
        ctx.addIssue({ code: "custom", message: "Two rows share an age" });
    }),
  expectedRevision: z.string().optional(),
});

/** Input of growthRates.reset: back to the shipped rule. */
export const resetGrowthRatesInputSchema = z.object({
  expectedRevision: z.string().optional(),
});

// ── What the conversion set aside ──

/** An item's place in a stored list, as a read handed it out. */
const listIndexSchema = zInt4.min(0);

/** A typed mix no profile took on the move to one glide path (the Benchmarks target, unused
 *  Custom rows, a preset with no profile). `rows` is null for a preset or an unreadable value;
 *  `canUse` is false when it can't become a profile's glide path today. */
export const setAsideEntrySchema = z.object({
  index: z.number().int().min(0),
  source: z.enum(["benchmarks", "custom", "preset"]),
  readable: z.boolean(),
  rows: z.array(storedRowSchema).nullable(),
  preset: z.string().nullable(),
  canUse: z.boolean(),
  /** Why it can't be used: its mix's issue, or `no_rows` (unreadable, or an unknown preset). */
  issue: mixIssueSchema,
});

/** What the household is told after the conversion; a kind this version doesn't know is kept.
 *  `index` is its place in the stored list, for dismissNote. */
const growthModelNoteSchema = z.object({
  index: z.number().int().min(0),
  kind: z.string(),
  value: z.string().optional(),
});

/** Output of growthModel.getSetAside, .useSetAside, .discardSetAside and .dismissNote. */
export const growthModelSetAsideSchema = z.object({
  setAside: z.array(setAsideEntrySchema),
  notes: z.array(growthModelNoteSchema),
  revision: z.string(),
});
export type GrowthModelSetAside = z.infer<typeof growthModelSetAsideSchema>;

/** An item is named by its place, which a removal moves: the read's revision is required, so a
 *  stale tab is refused rather than acting on another item. */
const listItemInput = {
  index: listIndexSchema,
  expectedRevision: z.string(),
};

/** Input of growthModel.useSetAside: the entry becomes `retirementProfileId`'s Custom glide
 *  path (a preset entry picks that preset), and the profile's previous Custom rows take the
 *  entry's place in the list. */
export const useSetAsideInputSchema = z.object({
  ...listItemInput,
  retirementProfileId: zId,
});

/** Input of growthModel.discardSetAside. */
export const discardSetAsideInputSchema = z.object(listItemInput);

/** Input of growthModel.dismissNote: clears one note. */
export const dismissNoteInputSchema = z.object(listItemInput);
