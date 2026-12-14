import type { CoastFireAnswer } from "@/lib/pure/retirement/coast-fire";
import {
  coastFireReadingOf,
  type CoastFireRunPeek,
} from "@/lib/pure/retirement/coast-fire-reading";
import type { RunState } from "@/lib/pure/readings/reading-state";
import { coastFireAnswerOf } from "./coast-fire-answer";

type Answer = {
  status: CoastFireAnswer["status"];
  age: number | null;
  retired?: boolean;
};

/** The Coast FIRE reading as served for these answers, on a plan whose first row is 2026 at
 *  age 46 with no primary person named, so an age reads as its year: 55 → "2035". */
export function coastFireReadingFor(
  baseline: Answer | undefined,
  simulated: Answer | undefined,
  notConfigured?: CoastFireRunPeek["notConfigured"],
) {
  const run: RunState = simulated
    ? { status: "ran", ranAt: "2026-01-01T00:00:00.000Z", preset: "default" }
    : { status: notConfigured ? "notSetUp" : "notRun" };
  return {
    ...reading(baseline, simulated, notConfigured),
    run,
    readAt: "2026-01-01T00:12:00.000Z",
  };
}

function reading(
  baseline: Answer | undefined,
  simulated: Answer | undefined,
  notConfigured?: CoastFireRunPeek["notConfigured"],
) {
  return coastFireReadingOf(
    {
      answer: {
        result: baseline
          ? {
              ...coastFireAnswerOf(baseline.status, baseline.age),
              retired: baseline.retired ?? false,
              endRetirementBalance: 0,
              sustainableWithdrawal: 0,
              projectedExpensesAtRetirement: 0,
              endRetirementBalanceToday: 0,
              sustainableWithdrawalToday: 40000,
              projectedExpensesAtRetirementToday: 38000,
              spendingYear: true,
            }
          : null,
        notes: [],
      },
      plan: { asOf: { year: 2026, age: 46 }, people: [] },
    },
    {
      result: simulated
        ? {
            ...coastFireAnswerOf(simulated.status, simulated.age),
            retired: simulated.retired ?? false,
            successRate: 0.9,
            stopNowSuccessRate: 0.5,
            confidenceThreshold: 0.9,
            stopNowPenaltyAvoidedShortfallRate: 0,
            stopNowMedianPenaltyAvoidedShortfallPV: 0,
          }
        : null,
      computedAt: simulated ? "2026-01-01T00:00:00.000Z" : null,
      ...(notConfigured ? { notConfigured } : {}),
    },
  );
}
