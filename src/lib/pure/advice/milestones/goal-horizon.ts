/** Brokerage goals by how soon they're due: money for a near goal belongs out of stocks. */
import { GOAL_HORIZON_YEARS } from "@/lib/config/milestones";
import { result } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";

type Goal = NonNullable<MilestoneInput["brokerageGoals"]>[number];

const list = (goals: readonly Goal[]) =>
  goals.map((g) => `${g.name} (${g.targetYear})`).join(", ");

/** Goals past their year, named for the household to update or close; null when none is. */
function pastNote(past: readonly Goal[]): string | null {
  if (past.length === 0) return null;
  return past.length === 1
    ? `${list(past)} is past its year: update or close it`
    : `${list(past)} are past their year: update or close them`;
}

export function goalHorizon(
  input: Pick<MilestoneInput, "brokerageGoals" | "asOfYear">,
): MilestoneResult {
  const goals = input.brokerageGoals;
  if (!goals || goals.length === 0) {
    return result("goalHorizon", {
      status: "unknown",
      headline: "No brokerage goals",
    });
  }
  const yearsOut = (g: Goal) => g.targetYear - input.asOfYear;
  // A goal past its year has no horizon to judge until it's updated or closed.
  const past = goals.filter((g) => yearsOut(g) < 0);
  const ahead = goals.filter((g) => yearsOut(g) >= 0);
  const note = pastNote(past);
  if (ahead.length === 0) {
    return result("goalHorizon", {
      status: "unknown",
      headline:
        past.length === 1
          ? "1 brokerage goal past its year"
          : `${past.length} brokerage goals past their year`,
      note,
    });
  }
  const soon = ahead.filter((g) => yearsOut(g) <= GOAL_HORIZON_YEARS.cash);
  const mid = ahead.filter(
    (g) =>
      yearsOut(g) > GOAL_HORIZON_YEARS.cash &&
      yearsOut(g) <= GOAL_HORIZON_YEARS.conservative,
  );
  if (soon.length > 0) {
    const mixNote = mid.length ? `Shift toward bonds for: ${list(mid)}` : null;
    return result("goalHorizon", {
      status: "behind",
      headline: `${soon.length} brokerage goal${soon.length === 1 ? "" : "s"} due within ${GOAL_HORIZON_YEARS.cash} years`,
      nextStep: `Move money for ${list(soon)} out of stocks into savings, CDs or I bonds — due within ${GOAL_HORIZON_YEARS.cash} years`,
      note: [mixNote, note].filter(Boolean).join(" · ") || null,
    });
  }
  // A past goal still open holds the milestone short of reached.
  return result("goalHorizon", {
    status: mid.length || past.length ? "onTrack" : "reached",
    headline: mid.length
      ? `${mid.length} goal${mid.length === 1 ? "" : "s"} ${GOAL_HORIZON_YEARS.cash}–${GOAL_HORIZON_YEARS.conservative} years out`
      : `Every brokerage goal${past.length ? " ahead" : ""} is ${GOAL_HORIZON_YEARS.conservative}+ years out`,
    nextStep: mid.length
      ? `Shift these goals' money to a conservative stock/bond mix as they get closer: ${list(mid)}`
      : null,
    note,
  });
}
