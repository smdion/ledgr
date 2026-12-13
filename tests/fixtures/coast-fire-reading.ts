import type { CoastFireAnswer } from "@/lib/pure/retirement/coast-fire";
import {
  coastFireReadingOf,
  type CoastFireRunPeek,
} from "@/lib/pure/retirement/coast-fire-reading";
import { coastFireAnswerOf } from "./coast-fire-answer";

type Answer = {
  status: CoastFireAnswer["status"];
  age: number | null;
  retired?: boolean;
};

/** The Coast FIRE reading for these answers, on a plan whose first row is 2026 at age 46 with
 *  no primary person named, so an age reads as its year: 55 → "2035". */
export function coastFireReadingFor(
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
