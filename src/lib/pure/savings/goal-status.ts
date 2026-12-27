/**
 * A savings goal's standing, judged on its own projection (`projectGoalBalances`): the one rule the
 * Savings page, the Dashboard's Savings Goals card and the chat word. A fixed goal is on track only
 * when the money in its target month, before that month's own spending, reaches the target.
 */
import { efundNeedKind } from "@/lib/config/display-labels/savings";
import type { GoalStatus } from "@/lib/config/display-labels/goal-status";
import type { TargetMode } from "@/lib/config/enum-values";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { isGoalMet } from "./savings-goal-met";
import { monthKey } from "./savings-projection";

/** The goal and its projected months, by month index from today's month. */
export type GoalStatusProjection = {
  current: number;
  target: number;
  targetMode: TargetMode;
  targetDate: string | null;
  /** The emergency fund's need after repay; null for any other goal, or with $0 essentials. */
  efundNeeded: number | null;
  monthlyAllocation: number;
  /** Each month's closing balance. */
  balances: readonly number[];
  monthEvents: readonly (readonly { amount: number }[] | null)[];
};

/** Half a cent: a balance this close to the target has reached it. */
const REACHED_WITHIN = 0.005;

type MonthsAhead = Pick<
  GoalStatusProjection,
  "target" | "balances" | "monthEvents"
>;

/** The month's balance before its own planned spending. */
function availableIn(p: MonthsAhead, month: number): number {
  const events = p.monthEvents[month] ?? [];
  return p.balances[month]! - sumBy(events, (e) => Math.min(0, e.amount));
}

/** The goal holds its target in this month, before the month's own planned spending. */
export function reachesTarget(p: MonthsAhead, month: number): boolean {
  return availableIn(p, month) >= p.target - REACHED_WITHIN;
}

/** The first month that reaches the target; -1 when none does. */
export function firstMonthReached(p: MonthsAhead): number {
  return p.balances.findIndex((_, month) => reachesTarget(p, month));
}

/** The months until a month index's close: index 0 closes this month, about a month away. */
export const monthsUntil = (monthIndex: number) => monthIndex + 1;

/** Months until the projection first reaches the goal's target: 0 once it is met, null when no
 *  projected month reaches it or the goal has no target to reach. */
export function monthsToTarget(p: GoalStatusProjection): number | null {
  const hasTarget = p.targetMode === "fixed" || p.efundNeeded !== null;
  if (!hasTarget || p.target <= 0) return null;
  if (p.current >= p.target || efundNeedKind(p.efundNeeded) === "funded")
    return 0;
  const reached = firstMonthReached(p);
  return reached === -1 ? null : monthsUntil(reached);
}

function fixedGoalStatus(
  p: GoalStatusProjection,
  monthDates: readonly Date[],
  today: Date,
): GoalStatus {
  const { targetDate } = p;
  if (isGoalMet(p)) return { kind: "funded" };
  if (!targetDate || new Date(targetDate + "T00:00:00") <= today)
    return { kind: "behind" };
  const dateMonth = monthDates.findIndex(
    (d) => monthKey(d) === targetDate.slice(0, 7),
  );
  // Past the view, the last month shown stands in for the target month.
  const checkedMonth = dateMonth === -1 ? p.balances.length - 1 : dateMonth;
  if (checkedMonth >= 0 && reachesTarget(p, checkedMonth))
    return { kind: "onTrack", reachedMonthIndex: firstMonthReached(p) };
  if (dateMonth === -1) return { kind: "pastView", targetDate };
  return {
    kind: "short",
    amount: roundToCents(p.target - availableIn(p, dateMonth)),
    targetDate,
  };
}

/** `monthDates` are the projection's month starts; `today` is the household's day. */
export function goalStatus(
  p: GoalStatusProjection,
  monthDates: readonly Date[],
  today: Date,
): GoalStatus {
  const overdrawn = p.balances.findIndex((b) => b < 0);
  if (overdrawn !== -1) return { kind: "overdrawn", monthIndex: overdrawn };
  if (p.targetMode === "bucket") return { kind: "bucket" };

  // With $0 essentials the emergency fund has no target, and reads as a fund with none below.
  const needed = p.efundNeeded;
  const efundNeed = efundNeedKind(needed);
  if (efundNeed === "funded") return { kind: "efundFunded" };
  if (efundNeed === "short" && needed !== null)
    return p.monthlyAllocation > 0
      ? { kind: "efundBuilding", needed }
      : { kind: "efundNotFunded", needed };

  if (p.targetMode === "fixed" && p.target > 0)
    return fixedGoalStatus(p, monthDates, today);

  if (p.monthlyAllocation <= 0) return { kind: "notFunded" };
  const plansSpending = p.monthEvents.some((events) =>
    (events ?? []).some((e) => e.amount < 0),
  );
  return plansSpending ? { kind: "spendingCovered" } : { kind: "accumulating" };
}
