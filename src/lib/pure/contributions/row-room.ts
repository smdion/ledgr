/** A limited row's room this year once the cap pass has run: what it can still take on its own. */
import { getLimitGroup } from "@/lib/config/account-types";
import { roundToCents } from "@/lib/utils/math";
import type { CapRow } from "./contribution-caps.types";
import { limitHolder } from "./joint-caps";

/** A row's room fields after the cap pass (none for a row with no bound). */
export type RowRoom = {
  /** Its holder's other rows in the group (limitHolder), yearly, as configured (money already in
   *  included). */
  othersInGroup?: number;
  /** The money the row can still take this year: the person's most in the group, net of money
   *  already in, less their other rows' money to come. Below 0 when those ask more. */
  room?: number;
  /** The most this row can be set to on its own (the room, at least 0, and at most all of pay), in
   *  its own terms. */
  maxValue?: number;
  /** One unit of the row's value as money still to come this year (the pay to come, in its own
   *  terms). */
  yearUnit?: number;
};

type RoomRow = Pick<CapRow, "id" | "personId" | "accountType"> &
  Parameters<typeof limitHolder>[0] & { contributionMethod?: string | null };

/** The most a value can be whatever the limit leaves: a percentage takes no more than all of pay. */
const mostOf = (row: RoomRow) =>
  row.contributionMethod === "percent_of_salary" ? 100 : Infinity;

/** A row's money still to come this year at its `value`, and one `unit` of that value as such money.
 *  Money already in for a once-a-year amount makes it less than their product. */
export type RowToCome = { money: number; value: number; unit: number };

/** Each limited row's room fields, from the pass's verdicts (`byRow`) and its money to come. */
export function rowRooms<R extends RoomRow>(
  rows: readonly R[],
  byRow: ReadonlyMap<number, { annual: number; maxEmployee: number | null }>,
  toComeOf: (id: number) => RowToCome,
): (row: R) => RowRoom {
  const key = (c: R) => `${limitHolder(c)}:${getLimitGroup(c.accountType)}`;
  const all = new Map<string, number>();
  const later = new Map<string, number>();
  const add = (sums: Map<string, number>, c: R, money: number) =>
    sums.set(key(c), (sums.get(key(c)) ?? 0) + money);
  for (const c of rows.filter((r) => getLimitGroup(r.accountType))) {
    add(all, c, byRow.get(c.id)!.annual);
    add(later, c, toComeOf(c.id).money);
  }
  return (c) => {
    const { annual, maxEmployee } = byRow.get(c.id)!;
    if (maxEmployee === null) return {};
    const { money, value, unit } = toComeOf(c.id);
    const room = roundToCents(maxEmployee - (later.get(key(c))! - money));
    // The part of its value's money that is already in takes none of the room.
    const alreadyIn = roundToCents(value * unit - money);
    const most = (Math.max(0, room) + alreadyIn) / unit;
    return {
      othersInGroup: all.get(key(c))! - annual,
      room,
      yearUnit: unit,
      ...(unit > 0 && {
        maxValue: Math.min(mostOf(c), Math.max(0, most)),
      }),
    };
  };
}
