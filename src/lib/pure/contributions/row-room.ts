/** A limited row's room this year once the cap pass has run: what it can still take on its own. */
import { getLimitGroup } from "@/lib/config/account-types";
import type { CapRow } from "./contribution-caps.types";
import { limitHolder } from "./joint-caps";

/** A row's room fields after the cap pass (none for a row with no bound). */
export type RowRoom = {
  /** Its holder's other rows in the group (limitHolder), yearly, as configured (money already in
   *  included). */
  othersInGroup?: number;
  /** The money the row can still take this year: the person's most in the group, net of money
   *  already in, less their other rows still paid there. Below 0 when those ask more. */
  room?: number;
  /** The most this row can be set to on its own (the room, at least 0, and at most all of pay), in
   *  its own terms. */
  maxValue?: number;
  /** One unit of the row's value as money this year: the row's value times this is what it puts
   *  in from now to the year's end (the pay still to come, in its own terms). */
  yearUnit?: number;
};

type RoomRow = Pick<CapRow, "id" | "personId" | "accountType"> &
  Parameters<typeof limitHolder>[0] & { contributionMethod?: string | null };

/** The most a value can be whatever the limit leaves: a percentage takes no more than all of pay. */
const mostOf = (row: RoomRow) =>
  row.contributionMethod === "percent_of_salary" ? 100 : Infinity;

/**
 * Each limited row's room fields, from the pass's verdicts (`byRow`). `unitOf`: one unit of the
 * row's value as money this year; `alreadyIn`: the row's job ended, so its money is in
 * (the pass's maxEmployee holds it already).
 */
export function rowRooms<R extends RoomRow>(
  rows: readonly R[],
  byRow: ReadonlyMap<number, { annual: number; maxEmployee: number | null }>,
  unitOf: (id: number) => number,
  alreadyIn: (row: R) => boolean,
): (row: R) => RowRoom {
  const key = (c: R) => `${limitHolder(c)}:${getLimitGroup(c.accountType)}`;
  const all = new Map<string, number>();
  const paid = new Map<string, number>();
  const add = (sums: Map<string, number>, c: R) =>
    sums.set(key(c), (sums.get(key(c)) ?? 0) + byRow.get(c.id)!.annual);
  for (const c of rows.filter((r) => getLimitGroup(r.accountType))) {
    add(all, c);
    if (!alreadyIn(c)) add(paid, c);
  }
  return (c) => {
    const { annual, maxEmployee } = byRow.get(c.id)!;
    if (maxEmployee === null) return {};
    const own = alreadyIn(c) ? 0 : annual;
    const room = maxEmployee - ((paid.get(key(c)) ?? 0) - own);
    const unit = unitOf(c.id);
    return {
      othersInGroup: all.get(key(c))! - annual,
      room,
      yearUnit: unit,
      ...(unit > 0 && {
        maxValue: Math.min(mostOf(c), Math.max(0, room) / unit),
      }),
    };
  };
}
