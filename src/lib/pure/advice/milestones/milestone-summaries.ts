/** What the Milestones page sums up from the judged results: what was reached and when, what
 *  is on pace, what is open, and the year's change. Apart from the judges, so the page doesn't load them. */
import { hasNoData } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  DatedWin,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";
import { safeDivide } from "@/lib/utils/math";

/** Every dated win, in date order. */
export function datedWins(results: readonly MilestoneResult[]): DatedWin[] {
  const entries = results
    .flatMap((result) => result.achievements.map((a) => ({ ...a, result })))
    .sort((a, b) => a.year - b.year || a.label.localeCompare(b.label));
  return entries.map(({ result, year, label }, i) => {
    const { status, group, value, target } = result;
    const isReached = status === "reached";
    return {
      result,
      year,
      label,
      opens:
        isReached &&
        group !== "foo" &&
        entries.findIndex((entry) => entry.result === result) === i,
      isBelowNow:
        isReached &&
        value !== null &&
        target !== null &&
        value.kind === target.kind &&
        value.amount < target.amount,
    };
  });
}

/** The milestones by what the page does with them. The FOO steps have their own card: only their
 *  dated wins are here. Each milestone is in one list, where a link to it lands. */
export function sortMilestones(results: readonly MilestoneResult[]): {
  won: DatedWin[];
  /** Met today, with no date to it: a rule to keep. */
  rules: MilestoneResult[];
  /** On pace for a year the plan gives, soonest first. */
  onPace: MilestoneResult[];
  /** Closest first; one already at its mark, or with no progress to measure, comes last. */
  open: MilestoneResult[];
  noData: MilestoneResult[];
  reachedCount: number;
} {
  const rows = results.filter((r) => r.group !== "foo");
  const reached = rows.filter(
    (r) => r.status === "reached" || r.status === "covered",
  );
  const won = datedWins(results);
  const opensAsWin = new Set(
    won.filter((win) => win.opens).map((win) => win.result.id),
  );
  const isOnPace = (r: MilestoneResult) =>
    r.status === "onTrack" && r.expectedYear !== null;
  const closeness = ({ progress }: MilestoneResult) =>
    progress === null || progress >= 1 ? -1 : progress;
  return {
    won,
    rules: reached.filter((r) => !opensAsWin.has(r.id)),
    onPace: rows
      .filter(isOnPace)
      .sort((a, b) => a.expectedYear! - b.expectedYear!),
    open: rows
      .filter((r) => !reached.includes(r) && !isOnPace(r) && !hasNoData(r))
      .sort((a, b) => closeness(b) - closeness(a)),
    noData: rows.filter(hasNoData),
    reachedCount: reached.length,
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
