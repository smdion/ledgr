/**
 * The household-wide Simulation assumptions every glide path shares (Q-GROWTH-MODEL): the
 * asset-class changes a household saved, the saved inflation spread and the saved clamp. A
 * glide path is only a mix; none of these varies by preset.
 */
import { inArray } from "drizzle-orm";
import { z } from "zod/v4";
import {
  SK_SIMULATION_CENTRE_ON_RATE_TABLE,
  SK_SIMULATION_CUSTOM_CLAMP_BOUNDS,
} from "@/lib/constants/settings-keys";
import { SIMULATION_CENTRE_LABELS } from "@/lib/config/display-labels/growth";
import {
  SIMULATION_RETURN_CLAMP_MAX,
  SIMULATION_RETURN_CLAMP_MIN,
} from "@/lib/constants";
import * as schema from "@/lib/db/schema";
import type { Db } from "@/lib/db";
import { readStoredSetting } from "@/lib/db/stored-setting";
import type { assetClassOverrideSchema } from "@/lib/db/shapes/asset-class-override";
import type { SavedInflationOverrides } from "@/lib/pure/simulation/inflation-risk";
import { arithmeticMean, geometricMean } from "@/lib/pure/simulation/random";
import { withInflation } from "@/lib/pure/simulation/inflation-rate";
import type { ReturnFigureKind } from "@/lib/config/enum-values";
import { toNumber } from "@/lib/utils/numbers";
import { mergeSettingAtomically } from "@/server/data/settings";

const SK_SIMULATION_ASSET_CLASS_OVERRIDES = "mc_asset_class_overrides";
const SK_SIMULATION_INFLATION_OVERRIDES = "mc_inflation_overrides";

export type AssetClassOverride = z.infer<typeof assetClassOverrideSchema>;

/** The stored shapes, as `updateClampBounds` and `updateAssetClassOverrides` write them. */
const clampBounds = z.looseObject({
  returnClampMin: z.number(),
  returnClampMax: z.number(),
});
const savedInflation = z.looseObject({ stdDev: z.number() });
const assetClassOverrides: z.ZodType<AssetClassOverride[]> = z.array(
  z.looseObject({
    id: z.number(),
    compoundedReturn: z.number().optional(),
    meanReturn: z.number().optional(),
    stdDev: z.number().optional(),
  }),
);

const KEYS = [
  SK_SIMULATION_ASSET_CLASS_OVERRIDES,
  SK_SIMULATION_INFLATION_OVERRIDES,
  SK_SIMULATION_CUSTOM_CLAMP_BOUNDS,
  SK_SIMULATION_CENTRE_ON_RATE_TABLE,
];

export type HouseholdAssumptions = {
  /** The saved asset-class changes; `[]` when none. */
  savedAssetOverrides: AssetClassOverride[];
  /** The saved inflation spread (null when none is saved). */
  savedInflationOverrides: SavedInflationOverrides;
  /** The return clamp: the saved bounds, else −50% / +100%. */
  clamp: { returnClampMin: number; returnClampMax: number };
  /** The Simulation's trials centre on the growth rate table; unset or unreadable: off. */
  centreOnRateTable: boolean;
  /** A saved assumption this version couldn't read, named; it reads as its default. */
  unreadable: string[];
};

/** The centring switch as stored: a boolean, else off with a note naming it. */
function readCentreSwitch(row: { value: unknown } | undefined) {
  if (row === undefined) return { centreOnRateTable: false, unreadable: [] };
  const read = z.boolean().safeParse(row.value);
  return read.success
    ? { centreOnRateTable: read.data, unreadable: [] }
    : {
        centreOnRateTable: false,
        unreadable: [SIMULATION_CENTRE_LABELS.unreadable],
      };
}

/** The household's saved assumptions, from app_settings rows a request has already read. */
export function householdAssumptionsFrom(
  rows: readonly { key: string; value: unknown }[],
): HouseholdAssumptions {
  const row = (key: string) => rows.find((r) => r.key === key);
  const assets = row(SK_SIMULATION_ASSET_CLASS_OVERRIDES);
  const bounds = row(SK_SIMULATION_CUSTOM_CLAMP_BOUNDS);
  const saved =
    bounds && readStoredSetting(bounds.key, bounds.value, clampBounds);
  const inflation = savedInflation.safeParse(
    row(SK_SIMULATION_INFLATION_OVERRIDES)?.value,
  );
  return {
    savedAssetOverrides:
      (assets &&
        readStoredSetting(assets.key, assets.value, assetClassOverrides)) ??
      [],
    savedInflationOverrides: inflation.success
      ? { stdDev: inflation.data.stdDev }
      : null,
    clamp: {
      returnClampMin: saved?.returnClampMin ?? SIMULATION_RETURN_CLAMP_MIN,
      returnClampMax: saved?.returnClampMax ?? SIMULATION_RETURN_CLAMP_MAX,
    },
    ...readCentreSwitch(row(SK_SIMULATION_CENTRE_ON_RATE_TABLE)),
  };
}

/** The saved changes with `changes` added: a class keeps each figure not sent, and a new return
 *  replaces its saved one, whichever kind that is. */
export function withAssetClassChanges(
  saved: readonly AssetClassOverride[],
  changes: readonly AssetClassOverride[],
): AssetClassOverride[] {
  const byId = new Map(saved.map((o) => [o.id, o]));
  for (const change of changes) {
    const next = { ...byId.get(change.id), ...change };
    if (change.compoundedReturn !== undefined) delete next.meanReturn;
    if (change.meanReturn !== undefined) delete next.compoundedReturn;
    byId.set(change.id, next);
  }
  return [...byId.values()];
}

/** Adds changes to the saved ones in one step, so two tabs' saves both stay; null clears them
 *  all. Returns what is saved. */
export function saveAssetClassChanges(
  db: Db,
  changes: readonly AssetClassOverride[] | null,
): Promise<AssetClassOverride[]> {
  return mergeSettingAtomically(
    db,
    SK_SIMULATION_ASSET_CLASS_OVERRIDES,
    (stored) => {
      if (changes === null) return [];
      const saved = assetClassOverrides.safeParse(stored);
      return withAssetClassChanges(saved.success ? saved.data : [], changes);
    },
  );
}

/** The household's saved assumptions, in one read of their settings. */
export async function loadHouseholdAssumptions(
  db: Db,
): Promise<HouseholdAssumptions> {
  const s = schema.appSettings;
  const rows = await db
    .select({ key: s.key, value: s.value })
    .from(s)
    .where(inArray(s.key, KEYS));
  return householdAssumptionsFrom(rows);
}

/** An asset class as stored: its return is the mean its `kind` names, so it isn't the engine's
 *  `meanReturn` until applyAssetClassOverrides converts it. */
export type StoredAssetClass = {
  id: number;
  name: string;
  storedReturn: number;
  stdDev: number;
  kind: ReturnFigureKind;
  /** The row names no published source: its figures are the household's own. */
  ownFigures: boolean;
};

/** A stored row as a class. A row with no kind holds an arithmetic mean. */
export const storedAssetClass = (
  row: Pick<
    typeof schema.assetClassParams.$inferSelect,
    "id" | "name" | "meanReturn" | "stdDev" | "kind" | "source"
  >,
): StoredAssetClass => ({
  id: row.id,
  name: row.name,
  storedReturn: toNumber(row.meanReturn),
  stdDev: toNumber(row.stdDev),
  kind: row.kind ?? "arithmetic",
  ownFigures: row.source === null,
});

/** An engine class with the rate it compounds at above inflation, as forecasts state it, and that
 *  rate with the plan's `inflation` on top: the two returns the class table shows. */
export const withCompoundedReturn = <
  T extends { meanReturn: number; stdDev: number },
>(
  c: T,
  inflation: number,
) => {
  const compoundedReturn = geometricMean(c.meanReturn, c.stdDev);
  return {
    ...c,
    compoundedReturn,
    compoundedWithInflation: withInflation(compoundedReturn, inflation),
  };
};

/** The engine's classes: each stored class with the household's saved changes, then the run's,
 *  on top. A compounded return becomes an arithmetic mean here, at the volatility in effect. */
export function applyAssetClassOverrides(
  base: readonly StoredAssetClass[],
  saved: readonly AssetClassOverride[] = [],
  run: readonly AssetClassOverride[] = [],
) {
  const byId = new Map(saved.map((o) => [o.id, o]));
  for (const o of run) byId.set(o.id, o);
  return base.map((ac) => {
    const own = byId.get(ac.id);
    const stdDev = own?.stdDev ?? ac.stdDev;
    const compounded =
      own?.compoundedReturn ??
      (ac.kind === "compounded" && own?.meanReturn === undefined
        ? ac.storedReturn
        : undefined);
    return {
      id: ac.id,
      name: ac.name,
      meanReturn:
        compounded === undefined
          ? (own?.meanReturn ?? ac.storedReturn)
          : arithmeticMean(compounded, stdDev),
      stdDev,
    };
  });
}
