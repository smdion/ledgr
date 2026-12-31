/** The bridge's unread values, live and on restore: saved settings, keys inside stored JSON and
 *  rows that earlier versions wrote and nothing reads go. No figure reads any of them. */
// No import from migration-converters.ts, which registers this one.
import {
  isEmpty,
  isRow,
  jsonArray,
  jsonObject,
  type Row,
  type Update,
} from "./converter-rows";
import type { RowDelete } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";
import { DROPPED_UNREAD_TABLES } from "./v0128-drops";

const SETTINGS = "app_settings";
const SALARIES = "salary_profiles";
const PLANNED = "savings_planned_transactions";
const SETTLED = "savings_planned_tx_settlements";
const CHANGES = "projection_overrides";

/** Settings of removed controls: the Simulation's return limits and its switch to typed rates, the
 *  Wealth Score's three-year tick, and the categories each living cost was mapped to. */
const UNREAD_SETTINGS: readonly string[] = [
  "mc_custom_clamp_bounds",
  "simulation_centre_on_rate_table",
  "use_salary_average_3_year",
  "living_cost_mapping",
];
/** Older versions' group for each permission, one setting apiece. */
const OLD_PERMISSION_GROUP = /^rbac_group_/;

/** An extra paycheck's saved copy of the job's net pay and schedule. */
const UNREAD_ROUTING_KEYS = [
  "baseNetPayPerCheck",
  "baseYear",
  "payPeriod",
  "anchorPayDate",
] as const;

/** A working year's account routing in Changes by year. */
const UNREAD_CHANGE_KEYS = [
  "routingMode",
  "accountOrder",
  "accountSplits",
  "accountCaps",
  "taxTypeCaps",
] as const;

/** `row` without `keys`; null when it holds none of them. */
function without(row: Row, keys: readonly string[]): Row | null {
  if (!keys.some((key) => Object.hasOwn(row, key))) return null;
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => !keys.includes(key)),
  );
}

/** A Salary Profile's entries with each extra paycheck's unread keys gone; null when none had any. */
function salariesAfter(salaries: Row): Row | null {
  const next: Row = { ...salaries };
  let changed = false;
  for (const [jobId, entry] of Object.entries(salaries)) {
    if (!isRow(entry) || !isRow(entry["extraPaycheckRouting"])) continue;
    const routing = without(entry["extraPaycheckRouting"], UNREAD_ROUTING_KEYS);
    if (!routing) continue;
    next[jobId] = { ...entry, extraPaycheckRouting: routing };
    changed = true;
  }
  return changed ? next : null;
}

/** Whether a row's field holds anything: a contribution cap of 0 does, an empty note doesn't. */
const setsSomething = (value: unknown) =>
  !isEmpty(value) &&
  value !== "" &&
  value !== false &&
  !(Array.isArray(value) && value.length === 0);

/** The working years' rows without their routing; a row left with only its year (and person) goes,
 *  for it changes nothing. A row with a typed note stays. Null when none held a routing. */
function changesAfter(rows: readonly unknown[]): unknown[] | null {
  const next = rows.flatMap((row) => {
    const kept = isRow(row) ? without(row, UNREAD_CHANGE_KEYS) : null;
    if (!kept) return [row];
    const { year: _year, personName: _person, ...rest } = kept;
    return Object.values(rest).some(setsSomething) ? [kept] : [];
  });
  return next.length !== rows.length || next.some((row, i) => row !== rows[i])
    ? next
    : null;
}

// Gated on the keys and rows themselves, never on a value: a replay finds none left.
export const UNREAD_VALUES_CONVERTER = {
  tables: [SETTINGS, SALARIES, PLANNED, SETTLED, CHANGES],
  runs: "afterSql",
  rowCounts: { shrinks: [SETTINGS, PLANNED], drops: DROPPED_UNREAD_TABLES },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const settings: RowDelete[] = rowsOf(tables, SETTINGS)
      .filter(({ key }) => {
        const name = String(key);
        return (
          UNREAD_SETTINGS.includes(name) || OLD_PERMISSION_GROUP.test(name)
        );
      })
      .map((row) => ({ table: SETTINGS, id: Number(row["id"]) }));
    const settled = new Set(
      rowsOf(tables, SETTLED).map((row) => Number(row["planned_tx_id"])),
    );
    const planned: RowDelete[] = rowsOf(tables, PLANNED)
      .filter(
        (row) => row["source"] === "rule" && !settled.has(Number(row["id"])),
      )
      .map((row) => ({ table: PLANNED, id: Number(row["id"]) }));
    const salaries: Update[] = rowsOf(tables, SALARIES).flatMap((row) => {
      const stored = jsonObject(row["salaries"]);
      const after = stored && salariesAfter(stored);
      if (!after) return [];
      return [
        { table: SALARIES, id: Number(row["id"]), set: { salaries: after } },
      ];
    });
    const changes: Update[] = rowsOf(tables, CHANGES).flatMap((row) => {
      if (row["override_type"] !== "accumulation") return [];
      const stored = jsonArray(row["overrides"]);
      const after = stored && changesAfter(stored);
      if (!after) return [];
      return [
        { table: CHANGES, id: Number(row["id"]), set: { overrides: after } },
      ];
    });
    return {
      updates: [...salaries, ...changes],
      deletes: [...settings, ...planned],
      notes: [
        `${settings.length} unread settings and ${planned.length} unread extra-paycheck rows deleted`,
        `${salaries.length} Salary Profiles and ${changes.length} Changes by year cleared of unread keys`,
      ],
    };
  },
} as const;
