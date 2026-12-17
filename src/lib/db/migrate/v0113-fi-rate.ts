/** The FI rate tag, live and on restore: each Retirement Profile's FI rate
 *  takes its household settings row's Initial Withdrawal Rate, the rate the FI
 *  target and Relocation read. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, type Update } from "./converter-rows";
import {
  householdRows,
  primaryPersonId,
  rowsOf,
} from "./v0112-retirement-one-source";

/** The FI rate tag. */
export const FI_RATE_TAG = "0045_v0113_fi_rate";

const PROFILES = "retirement_profiles";

/** Plain decimal text, surrounding spaces allowed. */
const PLAIN_DECIMAL = /^\s*-?(\d+\.?\d*|\.\d+)\s*$/;

/** A stored rate as decimal text, copied as stored; null for one that isn't a number. */
function rateText(value: unknown): string | null {
  if (typeof value === "number")
    return Number.isFinite(value) ? String(value) : null;
  return typeof value === "string" && PLAIN_DECIMAL.test(value)
    ? value.trim()
    : null;
}

// Gated on structure: a profile whose FI rate is empty. A replay finds every
// copied rate set and writes nothing.
export const FI_RATE_CONVERTER = {
  tables: ["people", "retirement_settings", PROFILES],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const household = householdRows(
      rowsOf(tables, "retirement_settings").filter(
        (s) => !isEmpty(s["profile_id"]),
      ),
      primaryPersonId(rowsOf(tables, "people")),
    );
    const updates: Update[] = [];
    const left: string[] = [];
    for (const profile of rowsOf(tables, PROFILES)) {
      if (!isEmpty(profile["fi_rate"])) continue;
      const rate = household.get(profile["id"])?.["withdrawal_rate"];
      if (rate === undefined) continue;
      const text = rateText(rate);
      if (text === null) {
        left.push(`profile ${String(profile["id"])}`);
        continue;
      }
      updates.push({
        table: PROFILES,
        id: Number(profile["id"]),
        set: { fi_rate: text },
      });
    }
    return {
      updates,
      notes: [
        `${updates.length} Retirement profiles take their FI rate from the Initial Withdrawal Rate`,
        ...left.map(
          (p) =>
            `FI rate left at the default 4%: ${p} holds an Initial Withdrawal Rate that isn't a number`,
        ),
      ],
    };
  },
} as const;
