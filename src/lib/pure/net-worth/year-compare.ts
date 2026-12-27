/** The two years a year comparison reads, and a section's rows. Compare Years, its printout and
 *  the chat all show these. A year or a figure with no record is a state, never $0. */
import type { CompareYearState } from "@/lib/config/display-labels/year-compare";
import { netWorthChangeBetween } from "./year-end-change";

export type CompareYear = { year: number; state: CompareYearState };
/** The two years in time order, so a change always runs from `earlier` to `later`. */
export type ComparePair = { earlier: CompareYear; later: CompareYear };

/** One figure in both years. Null: not recorded, or nothing to compare it with. */
export type CompareRow<Name extends string = string> = {
  name: Name;
  label: string;
  earlier: number | null;
  later: number | null;
  change: number | null;
  changePercent: number | null;
  /** A rate is a fraction, and so is its change. Absent: dollars. */
  unit?: "rate";
  /** A year that is recorded and has no such figure: a dash, not "Not recorded". */
  noFigure?: Record<"earlier" | "later", boolean>;
};
/** One card of the comparison. `groups` are its accounts, each with rows of its own. `notes`
 *  names what its figures leave out; `about` says where some of them come from; `see` is the page
 *  that has a figure this card doesn't. */
export type CompareSection<Name extends string = string> = {
  title: string;
  /** What each column is, when it isn't one of the two years compared. */
  columns?: { earlier: string; later: string };
  rows: CompareRow<Name>[];
  groups?: { id: string; title: string; rows: CompareRow[] }[];
  notes: string[];
  about: string[];
  see?: { says: string; page: string; href: string };
};

/** The years to compare: the ones picked, else the latest closed year and the closed one before
 *  it, else the latest two of any state. Null when no year is recorded and none is picked. */
export function yearsToCompare(
  recorded: readonly CompareYear[],
  picked?: { yearA: number; yearB: number },
): ComparePair | null {
  const stateOf = (year: number): CompareYear =>
    recorded.find((y) => y.year === year) ?? { year, state: "noRecord" };
  if (picked) {
    const { yearA, yearB } = picked;
    return {
      earlier: stateOf(Math.min(yearA, yearB)),
      later: stateOf(Math.max(yearA, yearB)),
    };
  }
  const newest = [...recorded].sort((a, b) => b.year - a.year);
  const closed = newest.filter((y) => y.state === "closed");
  const [later, earlier] = closed.length >= 2 ? closed : newest;
  if (!later) return null;
  return { earlier: earlier ?? stateOf(later.year - 1), later };
}

/** A money row, its change worked out as every page works out net worth's. */
export function compareMoney<Name extends string>(
  name: Name,
  label: string,
  { earlier, later }: { earlier: number | null; later: number | null },
): CompareRow<Name> {
  const change =
    earlier === null || later === null
      ? { change: null, changePercent: null }
      : netWorthChangeBetween(earlier, later);
  return { name, label, earlier, later, ...change };
}

/** A row of amounts that can fall on either side of zero (a gain, a change). Its change has no
 *  percent, which would mislead there. */
export const compareSigned = <Name extends string>(
  ...row: Parameters<typeof compareMoney<Name>>
): CompareRow<Name> => ({ ...compareMoney(...row), changePercent: null });

/** A row of rates (fractions). Its change is the gap between them, in percentage points. */
export const compareRate = <Name extends string>(
  name: Name,
  label: string,
  { earlier, later }: { earlier: number | null; later: number | null },
): CompareRow<Name> => ({
  name,
  label,
  unit: "rate",
  earlier,
  later,
  change: earlier === null || later === null ? null : later - earlier,
  changePercent: null,
});
