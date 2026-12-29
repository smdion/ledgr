// The wire shapes of the growth model's procedures. A client page imports TYPES only
// (`import type`), so it never bundles Zod. Shares and rates are fractions (0.6 is 60%), a typed
// rate as decimal text ("0.07"); a cleared field is no value and is refused, never read as 0.
import { z } from "zod/v4";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { SYSTEM_GLIDE_PATH_KEYS } from "@/lib/constants/glide-path";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import type { MixSource } from "./published-mix";
import { zDecimal, zId, zInt4 } from "@/lib/utils/zod-fields";

/** A profile's growth choice: a system glide path, Money Guy, Custom or the household's typed rates.
 *  The key `default` is shown as Balanced (labels: config/display-labels). */
export const glidePathKeySchema = z.enum(SIMULATION_PRESET_KEYS);
/** The three system glide paths. */
export const systemGlidePathKeySchema = z.enum(SYSTEM_GLIDE_PATH_KEYS);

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

/** What the server found wrong with a mix: `no_choice` (no growth choice made), `no_rows` (Custom has
 *  none), `off_100` (a row is off 100%), `gone_class` (a row names a deleted class). Read once, so
 *  no screen re-derives it. */
const mixIssueSchema = z.enum([
  "none",
  "no_choice",
  "no_rows",
  "off_100",
  "gone_class",
]);

/** Where a published mix comes from (MixSource). */
const mixSourceSchema = z.object({
  publisher: z.string(),
  product: z.string(),
  document: z.string(),
  date: z.string(),
  url: z.string().nullable(),
  note: z.string().nullable(),
}) satisfies z.ZodType<MixSource>;

/** The ages a published mix holds its limit's stocks (Fewer stocks at Balanced's); null: none. */
const limitedAgesSchema = z
  .object({ from: z.number(), to: z.number() })
  .nullable();

/** A choice that grows at a published rate of its own (Money Guy): the rule by the age today, rates as
 *  fractions. `today` is null with no plan: its `rate` is the published yearly one, `growsInAYear`
 *  what that earns in a year compounded monthly, and `mixRates`, what the pick's mix alone would
 *  compound at, is null when it can't run. `onForecasts`: every asset class holds the published
 *  forecast. */
const ownRatesSchema = z.object({
  source: mixSourceSchema,
  startAge: z.number(),
  startRate: z.number(),
  endAge: z.number(),
  endRate: z.number(),
  today: z
    .object({
      age: z.number(),
      retirementAge: z.number(),
      rate: z.number(),
      growsInAYear: z.number(),
      mixRates: z
        .object({ now: z.number(), atRetirement: z.number() })
        .nullable(),
    })
    .nullable(),
  onForecasts: z.boolean(),
});
export type PickOwnRates = z.infer<typeof ownRatesSchema>;

/** A typed rate as stored, never refused on read: it applies from its age until the next row's. */
const typedRateSchema = z.object({ age: z.number(), rate: z.string() });
export type TypedRate = z.infer<typeof typedRateSchema>;

// ── The profile's growth model ──

export const profileGrowthModelInputSchema = z.object({
  retirementProfileId: zId,
});

/** Output of growthModel.get and the profile writes. `growthChoice` is null until the household makes
 *  it. `rows`: the mix in effect; `customRows`: the profile's own rows; `source`: the published mix
 *  it follows (null: the household's own numbers); `stocksNowPercent`: the mix's stock share today
 *  (null: no age or no class mapped); `rates`: the yearly rates the choice grows at, by age, inflation
 *  included (empty with no plan, or when the plan can't run). */
export const profileGrowthModelSchema = z.object({
  retirementProfileId: zId,
  growthChoice: glidePathKeySchema.nullable(),
  assetClasses: z.array(growthAssetClassSchema),
  rows: z.array(storedRowSchema),
  customRows: z.array(storedRowSchema).nullable(),
  /** What the Custom editor opens on: the Custom rows, or while there are none the mix in effect,
   *  Balanced's with no choice made. */
  customStart: z.array(storedRowSchema),
  /** The household's one set of typed rates by age, as breakpoints, whatever the choice is. */
  typedRates: z.object({
    rows: z.array(typedRateSchema),
    usedBy: z.number().int().min(0),
    revision: z.string(),
  }),
  /** The choices that can't be made until their own rows are saved (Custom, the typed rates). */
  needRows: z.array(glidePathKeySchema),
  source: mixSourceSchema.nullable(),
  limitedAges: limitedAgesSchema,
  /** On the Money Guy choice only. */
  ownRates: ownRatesSchema.optional(),
  stocksNowPercent: z.number().nullable(),
  mixIssue: mixIssueSchema,
  rates: z.array(z.object({ age: z.number(), rate: z.number() })),
  /** A stored value this version can't read, each named: it reads as its default and the
   *  screen says so. */
  notes: z.array(z.string()),
  revision: z.string(),
  /** The profile's return source, and why its growth doesn't take it: the choice, when it grows at
   *  rates of its own; null while it does. */
  returns: z.object({
    source: z.enum(RETURN_SOURCES),
    unusedBecause: z.enum(["moneyGuy", "typedRates"]).nullable(),
  }),
});
export type ProfileGrowthModel = z.infer<typeof profileGrowthModelSchema>;

/** Output of growthModel.listUnanswered: the profiles with no growth choice, each with what its
 *  Simulation ran on until now (null: a value this version doesn't know) and the choices it can't make
 *  until their rows are saved; and whether the household typed growth rates by age, which its plans
 *  grew at. */
export const unansweredGrowthSchema = z.object({
  profiles: z.array(
    z.object({
      id: zId,
      name: z.string(),
      simulation: glidePathKeySchema.nullable(),
      needRows: z.array(glidePathKeySchema),
    }),
  ),
  typedRates: z.boolean(),
});
export type UnansweredGrowth = z.infer<typeof unansweredGrowthSchema>;

/** Input of growthModel.setReturnSource. */
export const setReturnSourceInputSchema = z.object({
  retirementProfileId: zId,
  returnSource: z.enum(RETURN_SOURCES),
});

/** Input of growthModel.setGrowthChoice. Custom is refused unless the profile has valid Custom
 *  rows, and the typed rates unless one is in effect today; the save of either makes the choice. */
export const setGrowthChoiceInputSchema = z.object({
  retirementProfileId: zId,
  growthChoice: glidePathKeySchema,
});

/** Input of growthModel.saveCustomGlidePath: replaces the Custom rows and picks Custom in one
 *  transaction, so an edit always reaches the run. `expectedRevision` (from the read) refuses
 *  a stale tab with CONFLICT; a refused save keeps the saved rows. */
export const saveCustomGlidePathInputSchema = z.object({
  retirementProfileId: zId,
  rows: glidePathRowsSchema,
  expectedRevision: z.string().optional(),
});

/** Input of growthModel.saveTypedRates: replaces the household's typed rates and chooses them for
 *  the profile in one transaction. The server drops a row that repeats the rate before it, and
 *  refuses rates that leave today's age with none. */
export const saveTypedRatesInputSchema = z.object({
  retirementProfileId: zId,
  rows: z
    .array(z.object({ age: ageSchema, rate: rateInputSchema }))
    .min(1)
    .superRefine((rows, ctx) => {
      if (new Set(rows.map((r) => r.age)).size !== rows.length)
        ctx.addIssue({ code: "custom", message: "Two rows share an age" });
    }),
  expectedRevision: z.string().optional(),
});

// ── The three system glide paths ──

/** Output of systemGlidePaths.list, .save and .reset. `isOwnVersion`: the household saved its own
 *  rows, the same for every profile. Otherwise `rows` is the published mix for the active profile,
 *  retiring at `retirementAge` (null: no plan, so the age the documents assume). */
export const systemGlidePathSchema = z.object({
  key: systemGlidePathKeySchema,
  assetClasses: z.array(growthAssetClassSchema),
  rows: z.array(storedRowSchema),
  mixIssue: mixIssueSchema,
  usedBy: z.number().int().min(0),
  isOwnVersion: z.boolean(),
  published: z.object({ shortName: z.string(), source: mixSourceSchema }),
  retirementAge: z.number().nullable(),
  limitedAges: limitedAgesSchema,
  revision: z.string(),
});
export type SystemGlidePath = z.infer<typeof systemGlidePathSchema>;

/** Input of systemGlidePaths.save: edits every profile on the path. */
export const saveSystemGlidePathInputSchema = z.object({
  key: systemGlidePathKeySchema,
  rows: glidePathRowsSchema,
  expectedRevision: z.string().optional(),
});

/** Input of systemGlidePaths.reset: drops the household's own rows, so the published mix applies
 *  again; refused when it names a class that is gone or turned off. */
export const resetSystemGlidePathInputSchema = z.object({
  key: systemGlidePathKeySchema,
  expectedRevision: z.string().optional(),
});
