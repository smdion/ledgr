/** The Dashboard Savings Goals card's line for each goal: `goalStatus`, the Savings page's rule,
 *  put into the card's dots and caption lines. */
import { goalStatusLabel } from "@/lib/config/display-labels/goal-status";
import type { GoalProjection } from "@/components/savings/types";
import { goalStatus } from "@/lib/pure/savings/goal-status";
import { formatDate } from "@/lib/utils/format";

export type CardGoalLine =
  /** Planned spending in the chosen years, and nothing to judge against a target. */
  | { kind: "planned"; totalPlanned: number }
  | { kind: "none" }
  | { kind: "funded" }
  /** The months the balance goes below $0 with planned spending. */
  | {
      kind: "overdrawn";
      shortfalls: { month: string; amount: number; descriptions: string[] }[];
    }
  | { kind: "needed"; needed: number; noContribution: boolean }
  /** On track: the rest to save, and the months until the projection reaches the target. */
  | { kind: "toGo"; needed: number; months: number }
  /** A shortfall by the target date, or a date past the chosen years: a note. */
  | { kind: "note"; label: string };

const GREEN_DOT = "bg-green-500";

/** The dot beside each goal's name. */
export const CARD_GOAL_DOT: Record<CardGoalLine["kind"], string> = {
  planned: GREEN_DOT,
  none: GREEN_DOT,
  funded: GREEN_DOT,
  overdrawn: "bg-red-500",
  needed: "bg-red-500",
  toGo: "bg-amber-500",
  note: "bg-amber-500",
};

function overdrawnMonths(gp: GoalProjection, monthDates: readonly Date[]) {
  return gp.balances.flatMap((balance, month) => {
    const outflows = (gp.monthEvents[month] ?? []).filter((e) => e.amount < 0);
    if (balance >= 0 || outflows.length === 0) return [];
    return [
      {
        month: formatDate(monthDates[month]!, "short"),
        amount: Math.abs(balance),
        descriptions: outflows.map((e) => e.description),
      },
    ];
  });
}

/** `totalPlanned` is the goal's planned spending in the chosen years (`plannedWithdrawals`). */
export function cardGoalLine(
  gp: GoalProjection,
  monthDates: readonly Date[],
  today: Date,
  totalPlanned: number,
): CardGoalLine {
  const status = goalStatus(gp, monthDates, today);
  const noContribution = gp.monthlyAllocation <= 0;
  switch (status.kind) {
    case "overdrawn": {
      const shortfalls = overdrawnMonths(gp, monthDates);
      return shortfalls.length > 0
        ? { kind: "overdrawn", shortfalls }
        : {
            kind: "needed",
            needed: -Math.min(...gp.balances),
            noContribution,
          };
    }
    case "efundBuilding":
    case "efundNotFunded":
      return { kind: "needed", needed: status.needed, noContribution };
    case "behind":
      return { kind: "needed", needed: gp.target - gp.current, noContribution };
    case "funded":
    case "efundFunded":
      return { kind: "funded" };
    case "onTrack":
      // Month index 0 closes this month: reached there is about a month away.
      return {
        kind: "toGo",
        needed: gp.target - gp.current,
        months: status.reachedMonthIndex + 1,
      };
    case "short":
    case "pastView":
      return { kind: "note", label: goalStatusLabel(status) };
    case "bucket":
    case "spendingCovered":
    case "accumulating":
    case "notFunded":
      return totalPlanned > 0
        ? { kind: "planned", totalPlanned }
        : { kind: "none" };
  }
}
