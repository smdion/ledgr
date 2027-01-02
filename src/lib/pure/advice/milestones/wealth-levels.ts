/** Money Guy's five levels of wealth: which one the household is at, and how far the next one is.
 *  Each test reads a milestone already judged, or a figure the milestones read. Money Guy gives
 *  level 4's test; the other four are Ledgr's. The words are in wealth-level-words.ts. */
import {
  EMERGENCY_FUND_MONTHS,
  SECURITY_SAVINGS_RATE,
  STRATEGY_STEPS,
  WEALTH_LEVELS,
  type WealthLevel,
} from "@/lib/config/milestones";
import type { BuiltInMilestoneId } from "@/lib/config/milestone-definitions";
import {
  currentFooStep,
  highInterestDebts,
} from "@/lib/pure/advice/milestones/financial-order-of-operations";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";
import {
  investedToMatch,
  meetsRateTarget,
  napkinGrowth,
} from "@/lib/pure/advice/milestones/milestones.shared";
import { prodigiousNetWorth } from "@/lib/pure/advice/milestones/wealth";
import { isOpenFooStep } from "@/lib/pure/advice/recommendations";
import { efundShortfall } from "@/lib/pure/savings/efund-words";
import { safeDivide, sumBy } from "@/lib/utils/math";

/** How far a level is: dollars still to go, and the share of the way (0–1). Null: not known, or
 *  not a distance in dollars. */
type Distance = {
  toGo: { amount: number; per: "once" | "month" } | null;
  progress: number | null;
};

export type WealthLevels = {
  /** The highest level whose test is passed; 0 when none is. */
  level: WealthLevel | 0;
  /** Each level's own test; null when its figures are missing. */
  met: Record<WealthLevel, boolean | null>;
  /** The level after this one; null at the last. */
  next: ({ level: WealthLevel } & Distance) | null;
  /** The steps that lead to level 2 and are behind. */
  openEarlySteps: number[];
  currentStep: number | null;
};

const NO_DISTANCE: Distance = { toGo: null, progress: null };
const once = (amount: number, progress: number): Distance => ({
  toGo: { amount, per: "once" },
  progress,
});

/** A milestone's result by id: evaluateMilestones gives every one the levels read. */
export function milestoneById(
  results: readonly MilestoneResult[],
  id: BuiltInMilestoneId,
): MilestoneResult {
  const found = results.find((r) => r.id === id);
  if (!found) throw new Error(`No milestone result for ${id}`);
  return found;
}

/** Level 3's two halves: a year's growth against a year's saving, and the savings rate. Null with
 *  no pay to save from. */
export function securityTest(
  { savings }: Pick<MilestoneInput, "savings">,
  now: Pick<MilestoneYear, "liquid">,
) {
  if (!savings || savings.compensation <= 0) return null;
  return {
    growthBeatsSaving: napkinGrowth(now.liquid) >= savings.savedWithMatch,
    /** The money whose growth matches the saving. */
    needed: investedToMatch(savings.savedWithMatch),
    /** Today's share of that money. */
    growthProgress: safeDivide(
      now.liquid,
      investedToMatch(savings.savedWithMatch),
    ),
    saved: savings.savedWithMatch,
    hasEmployerMoney: savings.employerMatch > 0,
    rate: savings.rate,
    savesEnough: meetsRateTarget(savings.rate, SECURITY_SAVINGS_RATE),
    monthlyGap:
      (SECURITY_SAVINGS_RATE * savings.compensation - savings.saved) / 12,
  };
}

/** The lump sums level 2 still asks for; `fund` is null when the emergency fund can't be sized. */
export function strategyGaps(
  input: Pick<
    MilestoneInput,
    "debts" | "efundMonths" | "efundEssentialMonthly"
  >,
) {
  const { efundMonths: months, efundEssentialMonthly: essentials } = input;
  return {
    debt: sumBy(highInterestDebts(input.debts ?? []), (d) => d.balance),
    fund:
      months !== null && essentials
        ? {
            gap: Math.max(0, efundShortfall(months, essentials)),
            target: EMERGENCY_FUND_MONTHS.min * essentials,
          }
        : null,
  };
}

function distanceTo(
  level: WealthLevel,
  input: MilestoneInput,
  results: readonly MilestoneResult[],
  now: MilestoneYear,
): Distance {
  switch (level) {
    case 1:
      return input.budgetLeft == null
        ? NO_DISTANCE
        : {
            toGo: { amount: -input.budgetLeft, per: "month" },
            progress: null,
          };
    case 2: {
      const { debt, fund } = strategyGaps(input);
      if (!fund) return NO_DISTANCE;
      const toGo = debt + fund.gap;
      // A missed match is a yearly amount, not a lump: the words name it.
      return toGo > 0
        ? once(toGo, 1 - toGo / (debt + fund.target))
        : NO_DISTANCE;
    }
    case 3: {
      const test = securityTest(input, now);
      if (!test) return NO_DISTANCE;
      return test.growthBeatsSaving
        ? {
            toGo: { amount: test.monthlyGap, per: "month" },
            progress: test.rate / SECURITY_SAVINGS_RATE,
          }
        : once(test.needed - now.liquid, test.growthProgress);
    }
    case 4: {
      const target = prodigiousNetWorth(now);
      const { progress } = milestoneById(results, "wealthFormula");
      return target === null || progress === null
        ? NO_DISTANCE
        : once(target - now.netWorth, progress);
    }
    case 5: {
      const { progress } = milestoneById(results, "fi");
      return input.fiTarget === null || progress === null
        ? NO_DISTANCE
        : once(Math.max(0, input.fiTarget - now.liquid), progress);
    }
  }
}

/** `results` are evaluateMilestones' of the same input. Null with no history yet. */
export function wealthLevels(
  input: MilestoneInput,
  results: readonly MilestoneResult[],
): WealthLevels | null {
  const now = input.years.at(-1);
  if (!now) return null;
  const openEarlySteps = results.flatMap((r) => {
    const step = STRATEGY_STEPS.find((n) => r.id === `foo${n}`);
    return step !== undefined && isOpenFooStep(r) ? [step] : [];
  });
  const security = securityTest(input, now);
  const formula = milestoneById(results, "wealthFormula").status;
  const fi = milestoneById(results, "fi");
  const met: WealthLevels["met"] = {
    1: input.budgetLeft == null ? null : input.budgetLeft >= 0,
    2:
      openEarlySteps.length > 0
        ? false
        : milestoneById(results, "foo4").status === "reached" || null,
    3: security && security.growthBeatsSaving && security.savesEnough,
    4: formula === "unknown" ? null : formula === "reached",
    // Covered: Social Security pays the whole Retirement budget, so nothing is left to fund.
    5:
      fi.status === "covered" ||
      (fi.value === null ? null : fi.status === "reached"),
  };
  const passed = WEALTH_LEVELS.findLast((l) => met[l.level] === true);
  const level = passed ? passed.level : 0;
  const next = WEALTH_LEVELS.find((l) => l.level > level)?.level;
  return {
    level,
    met,
    next: next
      ? { level: next, ...distanceTo(next, input, results, now) }
      : null,
    openEarlySteps,
    currentStep: currentFooStep(results),
  };
}
