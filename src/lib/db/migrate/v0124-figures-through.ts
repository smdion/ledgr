/** The figures-through tag, live and on restore: each Performance row with money recorded gets the
 *  day that money runs through, once. No recorded figure changes. */
// No import from migration-converters.ts, which registers this one.
import { calendarDayIn } from "../../utils/calendar-date";
import {
  asBool,
  type ConverterContext,
  isEmpty,
  jsonObject,
  parsedJson,
  type Row,
  type Update,
} from "./converter-rows";
import { householdZone } from "./v0112-bonus-year";
import { rowsOf } from "./v0112-retirement-one-source";

/** The figures-through tag. */
export const FIGURES_THROUGH_TAG = "0014_v0124_figures_through";

const RECORDS = "account_performance";
const SETTINGS = "app_settings";
const DAY = "figures_through";
/** The money put in that a row records, which its day speaks for. */
const PUT_IN = ["total_contributions", "employer_contributions"];
/** Its other money. Alone, it says nothing of what was put in. */
const OTHER_FLOWS = ["distributions", "rollovers", "fees"];

const settingOf = (settings: readonly Row[], key: string) =>
  settings.find((s) => s["key"] === key)?.["value"];

/** The household's calendar day of the old one stamp for all accounts; null for none, or for text
 *  that is no date. */
function stampDay(
  settings: readonly Row[],
  zone: string | undefined,
): string | null {
  const stored = settingOf(settings, "performance_last_updated");
  // JSON text on SQLite; on PostgreSQL the string itself, which isn't JSON.
  const stamp = parsedJson(stored) ?? stored;
  const at = new Date(typeof stamp === "string" ? stamp : NaN);
  return Number.isNaN(at.getTime()) ? null : calendarDayIn(at, zone);
}

/** The days the SimpleFIN fills kept for a row: what it held before the first, and the last day an
 *  estimate covered. */
function fillDays(settings: readonly Row[], record: Row): string[] {
  const ledger = jsonObject(settingOf(settings, "simplefin_fill_ledger"));
  const scope = jsonObject(ledger?.["performance"]);
  const year = jsonObject(scope?.[String(record["year"])]);
  return ["baselines", "estimatedThrough"].flatMap((map) => {
    const day = jsonObject(year?.[map])?.[String(record["id"])];
    return typeof day === "string" ? [day] : [];
  });
}

// Gated on structure: a row that records money, or is closed, and has no day. Ledgr writes a day
// with every flow it saves, so a replay over its own data writes nothing.
export const FIGURES_THROUGH_CONVERTER = {
  tables: [SETTINGS, RECORDS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
    context: ConverterContext,
  ) => {
    const settings = rowsOf(tables, SETTINGS);
    // The migrator runs without the app's TZ, so the zone is read here.
    const zone = householdZone(settings);
    const updates: Update[] = [];
    for (const record of rowsOf(tables, RECORDS)) {
      if (!isEmpty(record[DAY])) continue;
      const year = Number(record["year"]);
      const [first, last] = [`${year - 1}-12-31`, `${year}-12-31`];
      const isClosed = asBool(record["is_finalized"]) === true;
      const filled = fillDays(settings, record).sort().at(-1);
      const records = (fields: readonly string[]) =>
        fields.some((field) => Number(record[field] ?? 0) !== 0);
      const hasPutIn = records(PUT_IN);
      if (
        !isClosed &&
        filled === undefined &&
        !hasPutIn &&
        !records(OTHER_FLOWS)
      )
        continue;
      // Other money alone gets last year's end, as a save writes it (figuresThroughAfter).
      const typed = hasPutIn
        ? (stampDay(settings, zone) ??
          calendarDayIn(context.upgradeDay(), zone))
        : first;
      const day = isClosed ? last : (filled ?? typed);
      const inYear = day < first ? first : day > last ? last : day;
      updates.push({
        table: RECORDS,
        id: Number(record["id"]),
        set: { [DAY]: inYear },
      });
    }
    return {
      updates,
      notes: [`${updates.length} Performance rows given the day they run to`],
    };
  },
} as const;
