import { useToday } from "@/lib/hooks/use-today";
import { goalStatus } from "@/lib/pure/savings/goal-status";
import {
  GOAL_STATUS_TONE,
  goalStatusLabel,
} from "@/lib/config/display-labels/goal-status";
import type { GoalProjection } from "./types";

/** A goal's status on its own projection, as of the household's day. */
export function useGoalStatus(
  projection: GoalProjection,
  monthDates: readonly Date[],
): { label: string; color: string } {
  const status = goalStatus(projection, monthDates, useToday());
  return {
    label: goalStatusLabel(status),
    color: GOAL_STATUS_TONE[status.kind],
  };
}
