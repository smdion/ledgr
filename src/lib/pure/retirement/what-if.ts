/**
 * A plan what-if: the payload options one lever sets, why a lever can't run on this plan, and the
 * reading that sets the saved plan beside the what-if, both at fixed returns.
 */
import { MONTHS_PER_YEAR } from "@/lib/constants";
import type { WhatIfRefusal } from "@/lib/config/what-if-levers";
import type { SpendingSourceFacts } from "@/lib/pure/engine/types/index";
import type { WhatIf } from "./what-if.schema";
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

/** The engine payload options a what-if sets. */
export function payloadOptionsOf(
  whatIf: WhatIf | undefined,
): WhatIfPayloadOptions {
  if (!whatIf) return {};
  return whatIf.lever === "retireYears"
    ? { retirementAgeDelta: whatIf.years }
    : { retirementExpenseDelta: whatIf.monthly * MONTHS_PER_YEAR };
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
 *  job in the plan, as the timeline counts them. */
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
        retirementYear: p.birthYear + p.retirementAge,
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

/** Why `whatIf` can't run on `plan`, or null. A retire-age move reads only earners, as the
 *  withdrawal start year does; with none, it can't say whose retirement moves. */
export function whatIfRefusal(
  whatIf: WhatIf,
  plan: WhatIfPlan,
): WhatIfRefusal | null {
  if (whatIf.lever === "retirementSpending")
    return plan.retirementBudget + whatIf.monthly * MONTHS_PER_YEAR < 0
      ? "spendingBelowZero"
      : null;
  if (plan.earners.length === 0) return "noEarner";
  for (const { retirementYear, endYear } of plan.earners) {
    if (retirementYear < plan.firstYear) return "alreadyRetired";
    const moved = retirementYear + whatIf.years;
    if (moved < plan.firstYear) return "retiresInThePast";
    if (moved >= endYear) return "retiresAtPlanEnd";
  }
  return null;
}

/** One side at fixed returns: whether the plan holds, when money runs out, the nest egg at
 *  retirement and the end balance; null when the Fixed-return plan isn't set up. */
function fixedSide(verdict: PlanVerdictReading, nestEgg: NestEggReading) {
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

type Side = { verdict: PlanVerdictReading; nestEgg: NestEggReading };

/** The saved plan and the what-if side by side at fixed returns, from their plan verdict and
 *  nest egg readings, with the saved plan's cached Simulation; a what-if runs none.
 *  `spendingReach`: where the what-if's Retirement budget change can't reach. */
export function whatIfReadingOf(input: {
  whatIf: WhatIf;
  saved: Side;
  scenario: Side;
  spendingReach: ReturnType<typeof spendingLeverReach>;
}) {
  const { whatIf, saved, scenario, spendingReach } = input;
  return {
    topic: "whatIf" as const,
    whatIf,
    /** Both sides compare at fixed returns. */
    leads: "baseline" as const,
    sentence: null,
    today: saved.verdict.today,
    saved: fixedSide(saved.verdict, saved.nestEgg),
    savedSimulation: saved.verdict.simulated,
    scenario: fixedSide(scenario.verdict, scenario.nestEgg),
    spendingReach,
    notes: [...new Set([...scenario.verdict.notes, ...scenario.nestEgg.notes])],
  };
}

export type WhatIfReading = ReturnType<typeof whatIfReadingOf>;
