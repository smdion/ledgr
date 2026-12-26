/**
 * A stored value (app_settings, a jsonb or varchar column) checked once against
 * its writer's shape: a refused one is logged and read as stored, or left out
 * of the settings list when the setting holds a closed set.
 */
import { eq } from "drizzle-orm";
import { z } from "zod/v4";
import type { DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  SK_BROKERAGE_CONTRIBUTION_INCREASE,
  SK_BUDGET_ACTIVE_COLUMN,
  SK_CHAT_ALLOWED_MODELS,
  SK_CHAT_EFFORT,
  SK_CHAT_MODEL,
  SK_DATA_BROWSER_TABLE,
  SK_ONBOARDING_COMPLETED,
  SK_SIMULATION_RUN_SETTINGS,
  SK_TAX_FILING_STATUS_UPGRADE,
  SK_TAX_RETURN_FILER,
} from "@/lib/constants/settings-keys";
import { FILING_STATUS_UPGRADE_VALUES } from "@/lib/config/filing-status";
import { isAccessSettingKey } from "@/lib/config/permissions";
import { KNOWN_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import { BUDGET_CHANGES_COPIED_KEY } from "@/lib/db/migrate/v0112-budget-changes";
import { RETIREMENT_BUDGET_KEYS } from "@/lib/db/migrate/v0112-retirement-budget";
import { GROWTH_MODEL_RETIRED_KEYS } from "@/lib/db/migrate/v0113-growth-model";
import { BONUS_DESTINATIONS_KEY } from "@/lib/db/migrate/v0810-profile-sets";
import { FILING_STATUS_UPGRADE_KEY } from "@/lib/db/migrate/v0113-filing-status";
import {
  passOnAsStored,
  readStoredShape,
  storedValueLog,
  type StoredShapeRead,
} from "@/lib/db/stored-shape";

/** The stored value itself (`readStoredShape`). `source` names it in the
 *  log (`app_settings.<key>`, `<table>.<column>`); a refused value is logged
 *  once per process per source and passed on as stored. */
export function readStoredValue<S extends z.ZodType>(
  source: string,
  value: unknown,
  shape: S,
): z.output<S> {
  return passOnAsStored(checkStoredValue(source, value, shape));
}

function checkStoredValue<S extends z.ZodType>(
  source: string,
  value: unknown,
  shape: S,
): StoredShapeRead<z.output<S>> {
  return readStoredShape(value, shape, storedValueLog(source));
}

/** An app_settings value, read as `readStoredValue` reads one. */
export function readStoredSetting<S extends z.ZodType>(
  key: string,
  value: unknown,
  shape: S,
): z.output<S> {
  return readStoredValue(`app_settings.${key}`, value, shape);
}

/** The settings that hold one value of a closed set: their writer's shape. */
export const CLOSED_SET_SETTINGS: Record<string, z.ZodType> = {
  [SK_DATA_BROWSER_TABLE]: z.enum(KNOWN_TABLE_NAMES),
  [SK_TAX_FILING_STATUS_UPGRADE]: z.enum(FILING_STATUS_UPGRADE_VALUES),
};

const MOVED = "This setting has moved: reload the page.";
const CHAT_CARD = "Set this on the Chat card.";

/** Keys another writer owns, with the refusal a setting write gives: the keys a restore converter
 *  reads or removes, and keys whose own writer checks more than a shape. */
const REFUSED_SETTING_KEYS: ReadonlyMap<string, string> = new Map([
  ...RETIREMENT_BUDGET_KEYS.map((key) => [key, MOVED] as const),
  [BUDGET_CHANGES_COPIED_KEY, MOVED],
  [BONUS_DESTINATIONS_KEY, MOVED],
  ...GROWTH_MODEL_RETIRED_KEYS.map((key) => [key, MOVED] as const),
  [FILING_STATUS_UPGRADE_KEY, MOVED],
  // The chat's model choice: only the chat router writes it.
  [SK_CHAT_MODEL, CHAT_CARD],
  [SK_CHAT_ALLOWED_MODELS, CHAT_CARD],
  [SK_CHAT_EFFORT, CHAT_CARD],
  [SK_TAX_RETURN_FILER, "Choose who files the return in Settings → People."],
  [SK_SIMULATION_RUN_SETTINGS, "Set Trials and Tax Mode on Retirement."],
  [SK_BROKERAGE_CONTRIBUTION_INCREASE, "Set the annual increase on Brokerage."],
  [SK_BUDGET_ACTIVE_COLUMN, "Pick the active column on Budget."],
  // The first-admin gate: only onboarding and settleFirstRunGate write it.
  [
    SK_ONBOARDING_COMPLETED,
    "Only onboarding, a reset, a restore or an import sets this.",
  ],
]);

/** A key a setting write can name. */
export const writableSettingKey = z
  .string()
  .min(1)
  .superRefine((key, context) => {
    const message = isAccessSettingKey(key)
      ? "Set this in Settings → Access Control → RBAC Groups."
      : REFUSED_SETTING_KEYS.get(key);
    if (message !== undefined) context.addIssue({ code: "custom", message });
  });

type SettingRow = { key: string; value: unknown };

/** The app_settings rows as listed. A closed-set setting whose value this
 *  version doesn't know (a newer Ledgr's) is logged once and left out, so it
 *  reads as unset (its default); the stored row stays. */
export function readableSettingRows<R extends SettingRow>(rows: R[]): R[] {
  return rows.filter((row) => {
    const shape = CLOSED_SET_SETTINGS[row.key];
    const source = `app_settings.${row.key}`;
    return !shape || checkStoredValue(source, row.value, shape).fits;
  });
}

/** The setting under `key`, read and checked; undefined when unset. */
export async function loadStoredSetting<S extends z.ZodType>(
  db: DbOrTx,
  key: string,
  shape: S,
): Promise<z.output<S> | undefined> {
  const [row] = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, key));
  return row && readStoredSetting(key, row.value, shape);
}

const stampShape = z.string().optional();

/** A date-time stamp setting (`performance_last_updated`, …); undefined
 *  when unset. */
export function loadStoredStamp(
  db: DbOrTx,
  key: string,
): Promise<string | undefined> {
  return loadStoredSetting(db, key, stampShape);
}

/** A date-time stamp setting (`performance_last_updated`, …) from rows
 *  already loaded; undefined when unset. */
export function findStoredStamp(
  rows: readonly { key: string; value: unknown }[],
  key: string,
): string | undefined {
  return readStoredSetting(
    key,
    rows.find((r) => r.key === key)?.value,
    stampShape,
  );
}

/** A stamp setting's stored value, checked: for a reader that sets a
 *  refused stamp aside instead of passing it on. */
export function checkStoredStamp(
  key: string,
  value: unknown,
): StoredShapeRead<string | undefined> {
  return checkStoredValue(`app_settings.${key}`, value, stampShape);
}
