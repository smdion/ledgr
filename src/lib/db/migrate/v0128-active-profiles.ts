/** The active-profile tag, live and on restore: the Contribution, Salary and Retirement Profile that
 *  an app setting named by a loose id is marked active on its own row. */
// No import from migration-converters.ts, which registers this one.
import { storedRowId } from "../../utils/stored-integer";
import { asBool, parsedJson } from "./converter-rows";
import type { RowUpdate } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";

export const ACTIVE_PROFILES_TAG = "0031_v0128_active_profiles";

const SETTINGS = "app_settings";

/** Each kind, and its setting's key before this tag. */
const KINDS = [
  {
    title: "Contribution Profile",
    table: "contribution_profiles",
    key: "active_contrib_profile_id",
    isFirstUsed: false,
  },
  {
    title: "Salary Profile",
    table: "salary_profiles",
    key: "active_salary_profile_id",
    isFirstUsed: false,
  },
  {
    // With no id that names one, the plan ran on the first Retirement Profile, so that one is
    // marked. For the other two kinds, none was active.
    title: "Retirement Profile",
    table: "retirement_profiles",
    key: "active_retirement_profile_id",
    isFirstUsed: true,
  },
] as const;

/** The key a converted setting moves to: kept unread for a repair, and what tells a replay that a
 *  kind with none active was left so by the household. */
const convertedKey = (key: string) => `converted_${key}`;

/** The settings nothing reads after this tag, before and after it converts them. */
export const RETIRED_ACTIVE_PROFILE_KEYS: readonly string[] = KINDS.flatMap(
  ({ key }) => [key, convertedKey(key)],
);

export const ACTIVE_PROFILES_CONVERTER = {
  tables: [SETTINGS, ...KINDS.map(({ table }) => table)],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const settings = rowsOf(tables, SETTINGS);
    const settingOf = (key: string) => settings.find((s) => s["key"] === key);
    const results = KINDS.map(({ title, table, key, isFirstUsed }) => {
      const profiles = rowsOf(tables, table);
      const setting = settingOf(convertedKey(key)) ? undefined : settingOf(key);
      const updates: RowUpdate[] = setting
        ? [
            {
              table: SETTINGS,
              id: Number(setting["id"]),
              set: { key: convertedKey(key) },
            },
          ]
        : [];
      if (
        profiles.length === 0 ||
        profiles.some((p) => asBool(p["is_active"]) === true)
      )
        return { updates, notes: [] };
      const ids = profiles.map((p) => Number(p["id"]));
      const saved = storedRowId(parsedJson(setting?.["value"]), null);
      const named = saved !== null && ids.includes(saved) ? saved : null;
      const active = named ?? (isFirstUsed ? Math.min(...ids) : null);
      const why =
        named === null && setting ? ": its setting named no profile" : "";
      // An older backup's rows hold no flag, and a restore writes NULL, not the default, for a
      // column only some rows hold: every row gets one.
      for (const p of profiles)
        if (p["is_active"] == null && Number(p["id"]) !== active)
          updates.push({
            table,
            id: Number(p["id"]),
            set: { is_active: false },
          });
      if (active === null)
        return {
          updates,
          notes: setting ? [`no active ${title}${why}`] : [],
        };
      return {
        updates: [...updates, { table, id: active, set: { is_active: true } }],
        notes: [`active ${title}: id ${active}${why}`],
      };
    });
    return {
      updates: results.flatMap((r) => r.updates),
      notes: results.flatMap((r) => r.notes),
    };
  },
} as const;
