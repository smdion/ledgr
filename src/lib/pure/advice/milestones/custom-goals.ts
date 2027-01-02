/** The household's own goals, judged like the journey milestones. */
import {
  CUSTOM_GOAL_METRICS,
  type CustomGoalMetric,
  type MilestoneDefinition,
} from "@/lib/config/milestones";
import { formatCurrency } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import {
  expectedNote,
  firstYearAtLeast,
  inflateTarget,
  projectedYearAtTarget,
  reachedNote,
  result,
  unsplitYearsNote,
} from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  CustomGoal,
  MilestoneInput,
  MilestoneProjectionYear,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

/** A goal's measure in a history year; null when its retirement/brokerage split isn't known. */
function customGoalValue(
  metric: CustomGoalMetric,
  y: MilestoneYear,
): number | null {
  switch (metric) {
    case "netWorth":
      return y.netWorth;
    case "liquid":
      return y.liquid;
    case "invested":
      return y.liquid - y.cash;
    case "retirement":
      return y.retirement;
    case "brokerage":
      return y.brokerage;
  }
}

export function customGoal(
  goal: CustomGoal,
  input: MilestoneInput,
  now: MilestoneYear,
): MilestoneResult {
  const inflation = Number(input.projection?.prices.annualInflation ?? 0);
  const targetIn = (year: number) =>
    goal.todaysDollars
      ? inflateTarget(goal.target, goal.setYear, year, inflation)
      : goal.target;
  const value = (y: MilestoneYear) => customGoalValue(goal.metric, y);
  const current = value(now);
  const targetNow = targetIn(input.asOfYear);
  const reachedYear = firstYearAtLeast(input.years, value, targetIn);
  const nonLiquid = now.netWorth - now.liquid;
  // Projected liquid holds today's cash flat; invested is liquid less it.
  const projected =
    goal.metric === "liquid"
      ? (y: MilestoneProjectionYear) => y.liquid
      : goal.metric === "invested"
        ? (y: MilestoneProjectionYear) => y.liquid - now.cash
        : goal.metric === "netWorth"
          ? (y: MilestoneProjectionYear) => y.liquid + nonLiquid
          : null;
  const expected =
    reachedYear === null && projected && input.projection
      ? projectedYearAtTarget(
          input.projection,
          projected,
          targetNow,
          goal.todaysDollars,
        )
      : null;
  const def: MilestoneDefinition = {
    id: `custom:${goal.id}`,
    group: "custom",
    source: "custom",
    title: goal.label,
    rule: `${CUSTOM_GOAL_METRICS[goal.metric]} of ${formatCurrency(goal.target, 0)}${
      goal.todaysDollars ? ` in ${goal.setYear} dollars` : ""
    }.`,
    focus: { topic: "milestone", milestoneId: `custom:${goal.id}` },
  };
  const target = { kind: "currency", amount: targetNow } as const;
  if (current === null) {
    return result(def, {
      status: "unknown",
      headline: `${CUSTOM_GOAL_METRICS[goal.metric]} not known`,
      target,
      note: unsplitYearsNote(input.years, value),
    });
  }
  const base = {
    value: { kind: "currency", amount: current } as const,
    target,
    headline: `${formatCurrency(current, 0)} of ${formatCurrency(targetNow, 0)}`,
    expectedYear: expected?.year ?? null,
    expectedAge: expected?.age ?? null,
  };
  if (reachedYear !== null) {
    return result(def, {
      ...base,
      status: "reached",
      progress: 1,
      note: reachedNote(reachedYear, input.years, current >= targetNow),
      reachedYear,
      achievements: [
        {
          year: reachedYear,
          label: goal.label,
          isBelowNow: current < targetNow,
        },
      ],
    });
  }
  return result(def, {
    ...base,
    status:
      !projected || !input.projection
        ? "unknown"
        : expected
          ? "onTrack"
          : "behind",
    progress: Math.max(0, Math.min(1, safeDivide(current, targetNow, 0))),
    note: projected
      ? expectedNote(expected, input, goal.metric === "netWorth")
      : unsplitYearsNote(input.years, value),
    nextStep: `${formatCurrency(Math.max(0, targetNow - current), 0)} to go`,
    impact: { kind: "oneTime", amount: Math.max(0, targetNow - current) },
  });
}
