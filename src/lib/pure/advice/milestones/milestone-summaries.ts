/** What the Milestones page sums up from the judged results: what is open, what was reached and
 *  when, and the year's change. Apart from the judges, so the page doesn't load them. */
import { hasNoData } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";
import { safeDivide } from "@/lib/utils/math";

/** Reached milestones in date order. */
export function milestoneTimeline(
  results: readonly MilestoneResult[],
): { year: number; label: string; id: string }[] {
  return results
    .flatMap((r) => r.achievements.map((a) => ({ ...a, id: r.id })))
    .sort((a, b) => a.year - b.year || a.label.localeCompare(b.label));
}

/** The milestones by what the page does with them, the FOO steps left out (the levels card has
 *  them). Open ones come closest first; one already at its mark, or with no progress to measure,
 *  comes last. */
export function sortMilestones(results: readonly MilestoneResult[]): {
  open: MilestoneResult[];
  reached: MilestoneResult[];
  noData: MilestoneResult[];
} {
  const rows = results.filter((r) => r.group !== "foo");
  const isReached = (r: MilestoneResult) =>
    r.status === "reached" || r.status === "covered";
  const closeness = ({ progress }: MilestoneResult) =>
    progress === null || progress >= 1 ? -1 : progress;
  return {
    open: rows
      .filter((r) => !isReached(r) && !hasNoData(r))
      .sort((a, b) => closeness(b) - closeness(a)),
    reached: rows.filter(isReached),
    noData: rows.filter(hasNoData),
  };
}

/** Last finalized year next to now, for the "since last year" line. */
export function sinceLastYear(years: readonly MilestoneYear[]): {
  fromYear: number;
  netWorth: [number, number];
  liquidMultiple: [number, number] | null;
  wealthScore: [number, number] | null;
} | null {
  const now = years[years.length - 1];
  const before = [...years].reverse().find((y) => !y.isCurrent && y !== now);
  if (!now || !before) return null;
  const mult = (y: MilestoneYear) =>
    y.grossIncome === null ? null : safeDivide(y.liquid, y.grossIncome, null);
  const both = (a: number | null, b: number | null): [number, number] | null =>
    a !== null && b !== null ? [a, b] : null;
  return {
    fromYear: before.year,
    netWorth: [before.netWorth, now.netWorth],
    liquidMultiple: both(mult(before), mult(now)),
    wealthScore: both(before.wealthScore, now.wealthScore),
  };
}
