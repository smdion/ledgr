/**
 * The caller and seed helpers the projection-coverage parts share: the
 * projection and retirement routers, a Retirement budget, and the asset
 * classes and glide paths a Simulation runs on.
 */
import { seedFirstProfileWithRaise, createTestCallerFor } from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { eq } from "drizzle-orm";
import { clearSimulationPresets } from "../helpers/db-harness";
import type { SimulationPresetKey } from "@/lib/constants";
import { projectionRouter } from "@/server/routers/projection";
import { retirementRouter } from "@/server/routers/retirement";

export const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
  retirement: retirementRouter,
});

export type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Each seeded person's own retirement values, on their per-person row. */
export const PERSON_VALUES = {
  retirementAge: 65,
  endAge: 90,
  socialSecurityMonthly: "2500",
  ssStartAge: 67,
};

/** Every Retirement Profile's Retirement budget set to a typed yearly amount;
 *  settings seeded with no profile first get one, as tag 0027 gives them. */
export function setRetirementBudget(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  annualExpenses: number,
) {
  if (db.select().from(schema.retirementProfiles).all().length === 0)
    seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
  db.update(schema.retirementProfiles)
    .set({ retirementBudgetAmount: String(annualExpenses) })
    .run();
}

/** Two asset class rows (in place of the shipped ones) so glide path FK
 *  references work. */
export function seedAssetClasses(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  clearSimulationPresets(db);
  db.insert(schema.assetClassParams)
    .values({
      id: 1,
      name: "Stocks",
      meanReturn: "0.10",
      stdDev: "0.18",
      sortOrder: 1,
    })
    .run();
  db.insert(schema.assetClassParams)
    .values({
      id: 2,
      name: "Bonds",
      meanReturn: "0.04",
      stdDev: "0.06",
      sortOrder: 2,
    })
    .run();
}

/** Seed asset class correlations. */
export function seedCorrelations(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  db.insert(schema.assetClassCorrelations)
    .values({ classAId: 1, classBId: 2, correlation: "-0.2" })
    .run();
}

/** The seeded mix by age: 80/20 Stocks/Bonds at 30, 40/60 from 65. */
const SEEDED_MIX = [
  { age: 30, assetClassId: 1, allocation: "0.80" },
  { age: 30, assetClassId: 2, allocation: "0.20" },
  { age: 65, assetClassId: 1, allocation: "0.40" },
  { age: 65, assetClassId: 2, allocation: "0.60" },
];

/** Seed Moderate (the `default` system glide path, where a profile starts) holding the seeded mix. */
export function seedGlidePath(db: BetterSQLite3Database<typeof sqliteSchema>) {
  seedDefaultMcPreset(db);
  const moderate = db
    .select({ id: schema.simulationPresets.id })
    .from(schema.simulationPresets)
    .where(eq(schema.simulationPresets.key, "default"))
    .get()!;
  db.insert(schema.simulationPresetGlidePaths)
    .values(SEEDED_MIX.map((row) => ({ presetId: moderate.id, ...row })))
    .run();
}

/** The active Retirement Profile's glide path; a profile is made first when none exists. */
export function setProfileGrowth(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  pick: { glidePath: SimulationPresetKey },
): number {
  if (db.select().from(schema.retirementProfiles).all().length === 0)
    seedFirstProfileWithRaise(db, "0", PERSON_VALUES);
  db.update(schema.retirementProfiles).set(pick).run();
  return db.select().from(schema.retirementProfiles).get()!.id;
}

/** Settings' switch that centres the Simulation on the growth rate table. */
export function centreSimulationOnRateTable(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  db.insert(schema.appSettings)
    .values({ key: "simulation_centre_on_rate_table", value: true })
    .run();
}

/** The active profile on its own Custom glide path, holding the seeded mix. */
export function seedCustomGlidePath(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  const profileId = setProfileGrowth(db, { glidePath: "custom" });
  db.insert(schema.retirementProfileGlidePaths)
    .values(SEEDED_MIX.map((row) => ({ profileId, ...row })))
    .run();
}

/** Moderate's row (the `default` key), once. */
export function seedDefaultMcPreset(
  db: BetterSQLite3Database<typeof sqliteSchema>,
) {
  db.insert(schema.simulationPresets)
    .values({
      key: "default",
      label: "Moderate",
      sortOrder: 0,
      isActive: true,
    })
    .onConflictDoNothing()
    .run();
}
