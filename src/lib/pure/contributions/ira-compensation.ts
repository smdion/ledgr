import { sumBy } from "@/lib/utils/math";
import type { CapContext, CapRow } from "./contribution-caps.types";
import { type HeldMoney, heldYear } from "./already-in";

/** Holds each limit group's IRA rows (`bounded`) to taxable compensation:
 *  own pay, and for a spouse with less pay the other spouse's room (`spouses`, returnSpouses). */
export function holdIraRowsToCompensation(
  bounded: Map<string, number[]>,
  spouses: readonly number[],
  compensation: Map<number, number | null>,
  rows: readonly CapRow[],
  holdTo: (index: readonly number[], room: number) => void,
  /** Each row's employee money as held so far (holdTo updates it). */
  kept: HeldMoney,
): void {
  /** Their IRA money in the group so far (a higher earner's is already held). */
  const iraMoney = (index: readonly number[], pid: number) =>
    sumBy(index, (i) => (rows[i]!.personId === pid ? heldYear(kept, i) : 0));
  for (const index of bounded.values()) {
    // Each person is held to their own pay, the higher earner first; the
    // spouse with less pay adds the other's pay less the other's IRA money
    // (IRC 219(c)), IRA or not.
    const pids = [...new Set(index.map((i) => rows[i]!.personId!))].sort(
      (a, b) => (compensation.get(b) ?? 0) - (compensation.get(a) ?? 0),
    );
    for (const pid of pids) {
      const own = compensation.get(pid) ?? null;
      const spouse = spouses.includes(pid)
        ? spouses.find((q) => q !== pid)
        : undefined;
      const theirs =
        spouse === undefined ? 0 : (compensation.get(spouse) ?? null);
      // Unknown pay, their own or their spouse's: no bound.
      if (own === null || theirs === null) continue;
      const spouseRoom =
        spouse !== undefined && theirs > own
          ? Math.max(0, theirs - iraMoney(index, spouse))
          : 0;
      holdTo(
        index.filter((i) => rows[i]!.personId === pid),
        own + spouseRoom,
      );
    }
  }
}

export function compensationOf(
  ctx: CapContext,
  rows: readonly CapRow[],
  kept: HeldMoney,
) {
  const compensation = new Map(
    ctx.people.map((p) => [
      p.id,
      p.wages === null
        ? null
        : Math.max(
            0,
            p.wages -
              sumBy(
                rows.flatMap((r, i) =>
                  r.personId === p.id && r.reducesCompensation ? [i] : [],
                ),
                (i) => heldYear(kept, i),
              ),
          ),
    ]),
  );

  return { compensation };
}
