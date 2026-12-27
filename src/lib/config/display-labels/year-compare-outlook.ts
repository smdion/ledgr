// Compare Years' Retirement Outlook words: its rows, and the lines under them.
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import { formatDate } from "@/lib/utils/format";
import { formatList } from "@/lib/utils/format-list";
import { formatSuccessPercent } from "@/lib/utils/percent";
import { FI_SPENDING_LABELS } from "./fi-spending";
import type { PLAN_VERDICT_SENTENCES } from "./plan-verdict-sentences";
import { FALLS_SHORT_REASONS } from "./strategy-comparison";
import { FI_TARGET_LABELS } from "./wealth";

export const YEAR_COMPARE_OUTLOOK_ROWS = {
  fiTarget: "FI target",
  fiProgress: "FI progress",
} as const;

/** The plan's verdict on the day a year was closed. */
export const VERDICT_WORDS = {
  onTrack: "the plan was on track",
  needsAttention: "the plan needed attention",
  waitsForSimulation:
    "the Projection held at average returns, and the Simulation hadn't run for that day's plan",
  simulationNotSetUp:
    "the Projection held at average returns, and the Simulation wasn't set up",
} as const satisfies Record<
  Exclude<keyof typeof PLAN_VERDICT_SENTENCES, "notConfigured">,
  string
>;

/** A verdict as a year's close recorded it, and what it weighed. Rates are fractions. */
export type ClosedVerdict = {
  kind: keyof typeof VERDICT_WORDS;
  /** Where the Projection fell short; null when it held. */
  failure: { year: number; reason: keyof typeof FALLS_SHORT_REASONS } | null;
  /** Null: no run for that day's plan. */
  simulation: { successRate: number; bar: number } | null;
};

export function closedVerdictSays(
  year: number,
  recordedOn: string,
  { kind, failure, simulation }: ClosedVerdict,
): string {
  return [
    `When ${year} was closed on ${formatDate(recordedOn, "medium")}, ${VERDICT_WORDS[kind]}.`,
    ...(failure
      ? [
          `The Projection fell short in ${failure.year}: ${FALLS_SHORT_REASONS[failure.reason]}.`,
        ]
      : []),
    ...(simulation
      ? [
          `The Simulation's success rate was ${formatSuccessPercent(simulation.successRate)}, and on track needs ${formatSuccessPercent(simulation.bar)}.`,
        ]
      : []),
  ].join(" ");
}

export const noVerdictSays = (years: readonly number[]) =>
  `The plan's verdict for ${formatList(years.map(String))} wasn't recorded, and it can't be worked out now.`;

/** What closing a year that is over adds here. */
export const closingRecordsSays = (year: number) =>
  `Closing ${year} records its FI target and the plan's verdict.`;

export const verdictNowSays = (year: number) =>
  `The Retirement page has the plan's verdict for ${year} so far.`;

/** A close record from a later version, or one that is damaged. */
export const unreadableVerdictSays = (year: number) =>
  `Ledgr can't read the plan's verdict that closing ${year} recorded.`;

export const milestonesSay = (year: number, titles: readonly string[]) =>
  `Milestones first reached in ${year}: ${titles.join("; ")}.`;

export const MORE_MILESTONES =
  "The Milestones page has the rest, including any with no date recorded.";

/** Beside this year's target once the year is closed: it still moves with the budget. */
export const targetIsTodaysSays = (year: number) =>
  `${year}'s FI target is today's until the year ends.`;

/** Two targets that cover different spending (a Retirement Profile's choice). */
export const targetsDifferSays = (
  earlier: { year: number; covers: FiSpendingMode },
  later: { year: number; covers: FiSpendingMode },
) =>
  `The two FI targets cover different spending, which is part of the change: ${FI_SPENDING_LABELS[earlier.covers]} in ${earlier.year}, and ${FI_SPENDING_LABELS[later.covers]} in ${later.year}.`;

const NO_TARGET_WORDS = {
  covered: FI_TARGET_LABELS.covered,
  noBudget: "set a budget to get one",
} as const;
export const noFiTargetSays = (
  year: number,
  why: keyof typeof NO_TARGET_WORDS,
) => `${year} has no FI target: ${NO_TARGET_WORDS[why]}.`;
