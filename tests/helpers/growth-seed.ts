/** Retirement Profiles' growth, seeded as a household sets it on the page. */
import { asc, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/lib/db/schema-sqlite";

type Db = BetterSQLite3Database<typeof schema>;

/** One age and the yearly rate the plan grows at from it, inflation included. */
export type GrowthBand = { age: number; rate: number };

/** The one inflation rate every seeded settings row holds: a class's return is above inflation. */
function planInflation(db: Db): number {
  const rates = new Set(
    db
      .select({ rate: schema.retirementSettings.annualInflation })
      .from(schema.retirementSettings)
      .all()
      .map((r) => Number(r.rate)),
  );
  if (rates.size !== 1)
    throw new Error("seedGrowthRates needs one inflation rate in the settings");
  return [...rates][0]!;
}

/** Active asset classes, `count` at least: the ones there, then invented ones. */
function classesFor(db: Db, count: number): number[] {
  const c = schema.assetClassParams;
  const active = () =>
    db
      .select({ id: c.id })
      .from(c)
      .where(eq(c.isActive, true))
      .orderBy(asc(c.sortOrder), asc(c.id))
      .all()
      .map((r) => r.id);
  for (let n = active().length; n < count; n++)
    db.insert(c)
      .values({ name: `Class ${n}`, meanReturn: "0.05", stdDev: "0.1" })
      .run();
  return active();
}

/** Puts every Retirement Profile on a Custom mix that grows at exactly `bands`, for a test whose
 *  answer is worked at a stated rate: in each band one asset class holds the whole mix, its return
 *  typed by the household. Seed the profiles and their settings first; a call after a change to
 *  either replaces the one before. */
export function seedGrowthRates(db: Db, bands: readonly GrowthBand[]): void {
  const inflation = planInflation(db);
  const classes = classesFor(db, bands.length);
  db.delete(schema.retirementProfileGlidePaths).run();
  db.delete(schema.appSettings)
    .where(eq(schema.appSettings.key, "mc_asset_class_overrides"))
    .run();
  db.insert(schema.appSettings)
    .values({
      key: "mc_asset_class_overrides",
      value: bands.map(({ rate }, i) => ({
        id: classes[i]!,
        compoundedReturn: (1 + rate) / (1 + inflation) - 1,
      })),
    })
    .run();
  const ages = bands.flatMap(({ age }, i) => {
    const next = bands[i + 1];
    // A mix slides between its rows, so a band also ends with one.
    return next && next.age - 1 > age
      ? [
          { age, held: i },
          { age: next.age - 1, held: i },
        ]
      : [{ age, held: i }];
  });
  for (const { id: profileId } of db
    .select({ id: schema.retirementProfiles.id })
    .from(schema.retirementProfiles)
    .all()) {
    db.insert(schema.retirementProfileGlidePaths)
      .values(
        ages.flatMap(({ age, held }) =>
          classes.map((assetClassId, i) => ({
            profileId,
            age,
            assetClassId,
            allocation: i === held ? "1" : "0",
          })),
        ),
      )
      .run();
  }
  db.update(schema.retirementProfiles).set({ growthChoice: "custom" }).run();
}

/** Every Retirement Profile with its growth choice not made, as an upgrade leaves it: no plan. */
export function noGrowthChoice(db: Db): void {
  db.update(schema.retirementProfiles).set({ growthChoice: null }).run();
}
