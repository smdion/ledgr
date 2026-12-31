/**
 * A plan what-if: what a change to the saved plan sets in the engine's input, why it can't run on
 * this plan, and one side of the saved plan beside the changed one, both at fixed returns.
 */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import type { WhatIfRefusal } from "@/lib/config/what-if-levers";
import { overflowTargetCategory } from "@/lib/config/account-types";
import type {
  AccumulationOverride,
  SpendingSourceFacts,
} from "@/lib/pure/engine/types/index";
import { typedRetirementYear } from "@/lib/pure/household/household-timeline";
import { calendarMonth, calendarYear } from "@/lib/utils/date";
import { roundToCents } from "@/lib/utils/math";
import type { NestEggReading } from "./nest-egg-reading";
import type { PlanVerdictReading } from "./plan-verdict-reading";

/** `buildEnginePayload`'s what-if options; the saved settings are untouched. */
export type WhatIfPayloadOptions = {
  /** Everyone retires this many years later (negative: sooner). Applied before the timeline,
   *  so every window built from it moves too. */
  retirementAgeDelta?: number;
  /** The Retirement budget this many dollars a year higher (negative: lower). */
  retirementExpenseDelta?: number;
};

/** One or more changes to the saved plan, each 0 when not asked for: whole years later, dollars a
 *  month more in retirement, and dollars a month more saved until then. */
export type PlanChange = {
  retireYears: number;
  retirementSpending: number;
  extraSaving: number;
};

/** The engine payload options a what-if sets. Extra saving isn't one: `withExtraSaving`. */
export function payloadOptionsOf(
  change: PlanChange | undefined,
): WhatIfPayloadOptions {
  if (!change) return {};
  return {
    ...(change.retireYears && { retirementAgeDelta: change.retireYears }),
    ...(change.retirementSpending && {
      retirementExpenseDelta: change.retirementSpending * MONTHS_PER_YEAR,
    }),
  };
}

/** `overrides` with `monthly` more saved from next month to the year before retirement, in today's
 *  dollars: one deposit a year into the taxable account of Retirement money. */
export function withExtraSaving(
  overrides: readonly AccumulationOverride[],
  monthly: number,
  plan: { today: string; withdrawalsStartYear: number; inflation: number },
): AccumulationOverride[] {
  if (monthly <= 0) return [...overrides];
  const first = calendarYear(plan.today);
  const deposits: AccumulationOverride[] = [];
  for (let year = first; year < plan.withdrawalsStartYear; year++) {
    const months =
      year === first
        ? MONTHS_PER_YEAR - calendarMonth(plan.today)
        : MONTHS_PER_YEAR;
    const amount = roundToCents(
      monthly * months * Math.pow(1 + plan.inflation, year - first),
    );
    if (amount > 0)
      deposits.push({
        year,
        lumpSums: [
          {
            amount,
            targetAccount: overflowTargetCategory(),
            targetParentCategory: "Retirement",
          },
        ],
      });
  }
  return [...overrides, ...deposits].sort((a, b) => a.year - b.year);
}

/** The Retirement budget a year with a what-if's change; unchanged with none. */
export function withExpenseDelta(annual: number, delta: number | undefined) {
  return delta === undefined ? annual : annual + delta;
}

/** What a refusal reads of the saved plan: its first year, each earner's own retirement year and
 *  plan end year (people with a job in the plan), and the Retirement budget a year. */
export type WhatIfPlan = {
  firstYear: number;
  earners: readonly { retirementYear: number; endYear: number }[];
  retirementBudget: number;
};

/** The plan a refusal reads, from the saved plan's payload: its earners are the people with a
 *  job today. */
export function whatIfPlanOf(input: {
  firstYear: number;
  earnerIds: readonly number[];
  people: readonly {
    personId: number;
    birthYear: number;
    retirementAge: number;
    endAge: number;
  }[];
  retirementBudget: number;
}): WhatIfPlan {
  return {
    firstYear: input.firstYear,
    earners: input.people
      .filter((p) => input.earnerIds.includes(p.personId))
      .map((p) => ({
        retirementYear: typedRetirementYear(p),
        endYear: p.birthYear + p.endAge,
      })),
    retirementBudget: input.retirementBudget,
  };
}

/** Where a Retirement budget change can't reach: retirement years whose withdrawal is sized
 *  from the balance, and years whose spending is typed or carried from a typed year. */
export function spendingLeverReach(
  rows: readonly (
    | { phase: "accumulation" }
    | {
        phase: "decumulation";
        amountFromBalance: boolean;
        spendingSource: SpendingSourceFacts["spendingSource"];
      }
  )[],
) {
  const retired = rows.flatMap((row) =>
    row.phase === "decumulation" ? [row] : [],
  );
  return {
    sizedFromBalance: retired.some((row) => row.amountFromBalance),
    typedSpending: retired.some((row) => row.spendingSource !== "budget"),
  };
}

/** Why `change` can't run on `plan`, or null. A retire-age move reads only earners, as the
 *  withdrawal start year does; with none, it can't say whose retirement moves. */
export function whatIfRefusal(
  change: PlanChange,
  plan: WhatIfPlan,
): WhatIfRefusal | null {
  const spending = change.retirementSpending * MONTHS_PER_YEAR;
  if (spending < 0 && plan.retirementBudget + spending < 0)
    return "spendingBelowZero";
  if (change.retireYears === 0) return null;
  if (plan.earners.length === 0) return "noEarner";
  for (const { retirementYear, endYear } of plan.earners) {
    if (retirementYear < plan.firstYear) return "alreadyRetired";
    const moved = retirementYear + change.retireYears;
    if (moved < plan.firstYear) return "retiresInThePast";
    if (moved >= endYear) return "retiresAtPlanEnd";
  }
  return null;
}

/** One side at fixed returns: whether the plan holds, when money runs out, the nest egg at
 *  retirement and the end balance; null when the Fixed-return plan isn't set up. */
export function fixedSide(
  verdict: PlanVerdictReading,
  nestEgg: NestEggReading,
) {
  if ("absent" in verdict.baseline || !nestEgg.atRetirement) return null;
  const point = (p: NonNullable<NestEggReading["atRetirement"]>) => ({
    year: p.year,
    when: p.when,
    fixed: p.baseline,
  });
  return {
    holds: verdict.baseline.holds,
    failure: verdict.baseline.failure,
    atRetirement: point(nestEgg.atRetirement),
    atEnd: point(nestEgg.atEnd),
  };
}
