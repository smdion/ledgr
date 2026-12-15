/**
 * The household-wide parts of the growth model as Settings reads and edits them: the three
 * system glide paths and the fixed-rate table, each with the profiles on it and "Reset to
 * shipped". Each write checks the read's revision under a row lock and replaces the rows whole.
 */
import { asc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { z } from "zod/v4";
import type {
  GrowthRates,
  resetGrowthRatesInputSchema,
  resetSystemGlidePathInputSchema,
  saveGrowthRatesInputSchema,
  saveSystemGlidePathInputSchema,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";
import { GLIDE_PATH_KEYS, type GlidePathKey } from "@/lib/constants/glide-path";
import type { Db, DbOrTx } from "@/lib/db";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import { readReturnRatesFile } from "@/lib/db/migrate/reference-return-rates";
import * as schema from "@/lib/db/schema";
import {
  distinctRates,
  sameMixRows,
  storedMixRows,
  wireMix,
  type WireMixRow,
} from "@/lib/pure/simulation/growth-edit";
import { mixIssueOf } from "@/lib/pure/simulation/growth-model";
import { glidePathFromRows } from "@/lib/pure/simulation/stock-share";
import { firstRow } from "@/lib/utils/first-row";
import { lockedRow, lockReturnRates } from "@/server/data/lock-row";
import { readPick } from "./growth-model";
import {
  activeIdsOf,
  assertActiveClasses,
  checkRevision,
  editorClasses,
  loadGrowthClasses,
  revisionOf,
} from "./growth-model-edit";

type SystemKey = Exclude<GlidePathKey, "custom">;
const SYSTEM_KEYS = GLIDE_PATH_KEYS.filter(
  (k): k is SystemKey => k !== "custom",
);
type Classes = Awaited<ReturnType<typeof loadGrowthClasses>>;

/** Each profile's pick and growth choice as the readers take them. */
async function profilePicks(db: DbOrTx) {
  const r = schema.retirementProfiles;
  const rows = await db
    .select({ glidePath: r.glidePath, growth: r.growth })
    .from(r);
  return rows.map((row) => readPick(row));
}

/** The shipped rows of a system glide path, by class name, each age listing every active class
 *  (one the file leaves out at 0%), as a save stores them; `refused` names a shipped class that
 *  is gone or turned off. */
function shippedMix(key: SystemKey, classes: Classes) {
  const byName = new Map(classes.map((c) => [c.name, c]));
  const shipped = readSimulationPresetsFile().mc_preset_glide_paths.filter(
    (r) => r.preset === key,
  );
  const refused = shipped.filter((r) => !byName.get(r.asset_class)?.isActive);
  const rows = shipped.flatMap((r) => {
    const c = byName.get(r.asset_class);
    return c
      ? [{ age: r.age, assetClassId: c.id, allocation: r.allocation }]
      : [];
  });
  const active = [...activeIdsOf(classes)];
  const mix = glidePathFromRows(rows).map((at) => ({
    age: at.age,
    allocations: {
      ...Object.fromEntries(active.map((id) => [id, 0])),
      ...at.allocations,
    },
  }));
  return {
    rows: wireMix(mix),
    refused: [...new Set(refused.map((r) => r.asset_class))],
  };
}

/** A system glide path's stored mix. */
async function systemMix(db: DbOrTx, key: SystemKey) {
  const p = schema.simulationPresets;
  const preset = await db.select().from(p).where(eq(p.key, key)).then(firstRow);
  const g = schema.simulationPresetGlidePaths;
  const stored = preset
    ? await db.select().from(g).where(eq(g.presetId, preset.id))
    : [];
  return glidePathFromRows(stored);
}

async function systemView(
  db: Db,
  key: SystemKey,
  classes: Classes,
  usedBy: number,
): Promise<SystemGlidePath> {
  const mix = await systemMix(db, key);
  const rows = wireMix(mix);
  const shipped = shippedMix(key, classes);
  return {
    key,
    assetClasses: editorClasses(classes, rows, shipped.rows),
    rows,
    shippedRows: shipped.rows,
    mixIssue: mixIssueOf(mix, activeIdsOf(classes)),
    usedBy,
    isShipped: sameMixRows(rows, shipped.rows),
    revision: revisionOf(rows),
  };
}

/** The system glide paths named, in display order, each with the profiles on it. */
async function systemGlidePaths(db: Db, keys: readonly SystemKey[]) {
  const [classes, picks] = await Promise.all([
    loadGrowthClasses(db),
    profilePicks(db),
  ]);
  return Promise.all(
    keys.map((key) =>
      systemView(
        db,
        key,
        classes,
        picks.filter((p) => p.glidePath === key).length,
      ),
    ),
  );
}

/** The three system glide paths: Aggressive, Moderate, Conservative. */
export const listSystemGlidePaths = (db: Db) =>
  systemGlidePaths(db, SYSTEM_KEYS);

async function systemGlidePath(db: Db, key: SystemKey) {
  const [one] = await systemGlidePaths(db, [key]);
  if (!one) throw new Error(`No glide path read for ${key}`);
  return one;
}

/** Replaces a system glide path's rows under its preset row's lock. */
async function writeSystemRows(
  db: Db,
  key: SystemKey,
  expectedRevision: string | undefined,
  rowsFor: (tx: DbOrTx) => Promise<WireMixRow[]>,
) {
  await db.transaction(async (tx) => {
    const p = schema.simulationPresets;
    const found = await tx
      .select({ id: p.id })
      .from(p)
      .where(eq(p.key, key))
      .then(firstRow);
    const preset = found && (await lockedRow(tx, p, found.id));
    if (!preset)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "This glide path is missing. Restart Ledgr to restore it.",
      });
    checkRevision(
      expectedRevision,
      revisionOf(wireMix(await systemMix(tx, key))),
    );
    const rows = await rowsFor(tx);
    const g = schema.simulationPresetGlidePaths;
    await tx.delete(g).where(eq(g.presetId, preset.id));
    await tx
      .insert(g)
      .values(storedMixRows(rows).map((r) => ({ ...r, presetId: preset.id })));
  });
  return systemGlidePath(db, key);
}

/** Saves a system glide path: every profile on it changes. */
export function saveSystemGlidePath(
  db: Db,
  input: z.infer<typeof saveSystemGlidePathInputSchema>,
) {
  return writeSystemRows(db, input.key, input.expectedRevision, async (tx) => {
    await assertActiveClasses(tx, input.rows);
    return input.rows;
  });
}

/** Restores a system glide path's shipped rows; refused when one names a class that is gone
 *  or turned off. */
export function resetSystemGlidePath(
  db: Db,
  input: z.infer<typeof resetSystemGlidePathInputSchema>,
) {
  return writeSystemRows(db, input.key, input.expectedRevision, async (tx) => {
    const shipped = shippedMix(input.key, await loadGrowthClasses(tx));
    if (shipped.refused.length > 0)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: `The shipped glide path uses ${shipped.refused.join(", ")}, which no longer exists or is turned off.`,
      });
    await assertActiveClasses(tx, shipped.rows);
    return shipped.rows;
  });
}

// ── The fixed-rate table ──

const rateText = (rate: string | number) => Number(rate).toFixed(6);

function shippedRates() {
  const file = readReturnRatesFile();
  return {
    rows: file.rows.map((r) => ({ age: r.age, rate: rateText(r.rate) })),
    source: { name: file.sourceName, url: file.sourceUrl },
  };
}

async function storedRates(db: DbOrTx) {
  const t = schema.returnRateTable;
  const rows = await db.select().from(t).orderBy(asc(t.age));
  return rows.map((r) => ({ age: r.age, rate: rateText(r.rateOfReturn) }));
}

/** The fixed-rate table, its shipped rows and their source, and the profiles on it. */
export async function getGrowthRates(db: Db): Promise<GrowthRates> {
  const [rows, picks] = await Promise.all([storedRates(db), profilePicks(db)]);
  const shipped = shippedRates();
  return {
    rows,
    shippedRows: shipped.rows,
    usedBy: picks.filter((p) => p.growth === "table").length,
    isShipped: revisionOf(rows) === revisionOf(shipped.rows),
    source: shipped.source,
    revision: revisionOf(rows),
  };
}

/** Replaces the whole table under the return rates' lock; a row that repeats the rate before
 *  it goes. */
async function writeRates(
  db: Db,
  expectedRevision: string | undefined,
  rows: readonly { age: number; rate: string }[],
) {
  await db.transaction(async (tx) => {
    const t = schema.returnRateTable;
    await lockReturnRates(tx);
    checkRevision(expectedRevision, revisionOf(await storedRates(tx)));
    await tx.delete(t);
    await tx.insert(t).values(
      distinctRates(rows).map((r) => ({
        age: r.age,
        rateOfReturn: rateText(r.rate),
      })),
    );
  });
  return getGrowthRates(db);
}

/** Saves the fixed-rate table: every profile on Fixed rates changes. */
export function saveGrowthRates(
  db: Db,
  input: z.infer<typeof saveGrowthRatesInputSchema>,
) {
  return writeRates(db, input.expectedRevision, input.rows);
}

/** Restores the shipped rates, the whole table in one transaction. */
export function resetGrowthRates(
  db: Db,
  input: z.infer<typeof resetGrowthRatesInputSchema>,
) {
  return writeRates(db, input.expectedRevision, shippedRates().rows);
}
