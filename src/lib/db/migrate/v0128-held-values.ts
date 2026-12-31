/** The held-values tag, live and on restore: a stored value no save takes becomes the one the app
 *  already reads it as, decided by the app's own reader of it. One figure moves: a later Salary
 *  Profile switch (profile-switches.ts) used a pay raise below -100% as saved. */
// No import from migration-converters.ts, which registers these.
import {
  ACCOUNT_OWNERSHIP_VALUES,
  type AccountOwnership,
} from "../../config/enum-values";
import { storedBudgetAmount } from "../../pure/budget/item-amount";
import { isJointPayrollRow } from "../../pure/contributions/row-pay";
import { withOneEmergencyFund } from "../../pure/savings/emergency-fund-mark";
import { readAutoVersionSchedule } from "../backup/auto-version-schedule";
import {
  asBool,
  isEmpty,
  jsonArray,
  noteWhere,
  parsedJson,
  type Update,
} from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";
import { HELD_MATCH_CONVERTER } from "./v0128-held-match";
import { HELD_RATES_CONVERTER } from "./v0128-held-rates";
import { HELD_RELOCATION_CONVERTER } from "./v0128-held-relocation";

/** @internal The held-values tag (tests import it; knip --production). */
export const HELD_VALUES_TAG = "0029_v0128_held_values";

type Tables = Readonly<Record<string, readonly unknown[] | undefined>>;

const ACCOUNTS = "contribution_accounts";
const ITEMS = "budget_items";
const GOALS = "savings_goals";
const APP_SETTINGS = "app_settings";

/** A joint account with no job, marked as paid through payroll, is paid outside it. */
export const JOINT_PAYROLL_CONVERTER = {
  tables: [ACCOUNTS],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const updates = rowsOf(tables, ACCOUNTS).flatMap((row): Update[] => {
      const ownership = ACCOUNT_OWNERSHIP_VALUES.find(
        (o): o is AccountOwnership => o === row["ownership"],
      );
      const isHeld =
        ownership !== undefined &&
        isJointPayrollRow({
          ownership,
          jobId: isEmpty(row["job_id"]) ? null : Number(row["job_id"]),
          isPayrollDeducted: asBool(row["is_payroll_deducted"]),
        });
      return isHeld
        ? [
            {
              table: ACCOUNTS,
              id: Number(row["id"]),
              set: { is_payroll_deducted: false },
            },
          ]
        : [];
    });
    return {
      updates,
      notes: [
        noteWhere(
          "accounts the household shares, with no job, taken off payroll",
          updates.map((u) => `${ACCOUNTS} ${u.id} is_payroll_deducted`),
        ),
      ],
    };
  },
} as const;

/** A budget amount saved as decimal text becomes its number; other text stays, for it reads as no
 *  amount at all. */
export const BUDGET_TEXT_CONVERTER = {
  tables: [ITEMS],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const asRead = (stored: unknown) => {
      if (typeof stored !== "string") return stored;
      const amount = storedBudgetAmount(stored);
      return amount !== null && Number.isFinite(amount) ? amount : stored;
    };
    const updates = rowsOf(tables, ITEMS).flatMap((row): Update[] => {
      const amounts = jsonArray(row["amounts"]);
      const read = amounts?.map(asRead);
      if (!amounts || !read || read.every((a, i) => a === amounts[i]))
        return [];
      return [{ table: ITEMS, id: Number(row["id"]), set: { amounts: read } }];
    });
    return {
      updates,
      notes: [
        noteWhere(
          "budget lines with amounts saved as text set to numbers",
          updates.map((u) => `${ITEMS} ${u.id} amounts`),
        ),
      ],
    };
  },
} as const;

/** With several funds marked as the emergency fund, only the one Ledgr uses keeps the mark. Marks
 *  on inactive funds alone stay: today's app leaves one there, and it counts again once its fund is
 *  active. */
export const ONE_EMERGENCY_FUND_CONVERTER = {
  tables: [GOALS],
  runs: "afterSql",
  convert: (tables: Tables) => {
    const funds = rowsOf(tables, GOALS).map((row) => ({
      id: Number(row["id"]),
      priority: Number(row["priority"]),
      isActive: asBool(row["is_active"]) === true,
      isEmergencyFund: asBool(row["is_emergency_fund"]) === true,
    }));
    const read = withOneEmergencyFund(funds);
    const updates = read.some((f) => f.isEmergencyFund)
      ? funds
          .filter((f, i) => f.isEmergencyFund && !read[i]?.isEmergencyFund)
          .map((f) => ({
            table: GOALS,
            id: f.id,
            set: { is_emergency_fund: false },
          }))
      : [];
    return {
      updates,
      notes: [
        noteWhere(
          "extra emergency fund marks taken off",
          updates.map((u) => `${GOALS} ${u.id} is_emergency_fund`),
        ),
      ],
    };
  },
} as const;

/** An automatic-version schedule this version can't read goes: with none stored, versions are made
 *  on the default, which is what it already runs as. */
export const VERSION_SCHEDULE_CONVERTER = {
  tables: [APP_SETTINGS],
  runs: "afterSql",
  rowCounts: { shrinks: [APP_SETTINGS] },
  convert: (tables: Tables) => {
    const setting = (key: string) =>
      rowsOf(tables, APP_SETTINGS).find((row) => row["key"] === key);
    // Text that isn't JSON is a string PostgreSQL's driver already read.
    const valueOf = (row: ReturnType<typeof setting>) =>
      parsedJson(row?.["value"]) ?? row?.["value"];
    const schedule = setting("version_auto_schedule");
    const stored = valueOf(schedule);
    const { schedule: read, runs } = readAutoVersionSchedule(
      stored,
      valueOf(setting("version_auto_cron")),
    );
    const isHeld =
      schedule !== undefined &&
      !isEmpty(stored) &&
      (stored !== read || runs.kind !== read);
    const deletes = isHeld
      ? [{ table: APP_SETTINGS, id: Number(schedule["id"]) }]
      : [];
    return {
      updates: [],
      deletes,
      notes: [
        noteWhere(
          "unreadable schedules for automatic versions removed, so the default is stored as it runs",
          deletes.map((d) => `${APP_SETTINGS} ${d.id}`),
        ),
      ],
    };
  },
} as const;

/** The tag's entry for MIGRATION_CONVERTERS. */
export const HELD_VALUES_CONVERTERS = {
  [HELD_VALUES_TAG]: [
    HELD_RATES_CONVERTER,
    HELD_MATCH_CONVERTER,
    JOINT_PAYROLL_CONVERTER,
    BUDGET_TEXT_CONVERTER,
    HELD_RELOCATION_CONVERTER,
    ONE_EMERGENCY_FUND_CONVERTER,
    VERSION_SCHEDULE_CONVERTER,
  ],
} as const;
