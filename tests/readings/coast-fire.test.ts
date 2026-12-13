/**
 * The coast_fire tool carries the Coast FIRE reading's lead, verdict, when and sentence,
 * on a plan whose answers disagree: Baseline says today, the Simulation says stopping today fails.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { coastFireReadingOf } from "@/lib/pure/retirement/coast-fire-reading";
import { coastFire } from "@/server/tools/coast-fire-tool";
import { coastFireAnswerOf } from "../fixtures/coast-fire-answer";
import { contractBreaks, shapedBy } from "./contract";

const reading = coastFireReadingOf(
  {
    answer: {
      result: {
        ...coastFireAnswerOf("already_coast", 39),
        retired: false,
        endRetirementBalance: 0,
        sustainableWithdrawal: 0,
        projectedExpensesAtRetirement: 0,
        endRetirementBalanceToday: 250000,
        sustainableWithdrawalToday: 40000,
        projectedExpensesAtRetirementToday: 38000,
      },
      notes: [],
    },
    plan: {
      asOf: { year: 2026, age: 39 },
      people: [
        { name: "Alex", birthYear: 1987 },
        { name: "Sam", birthYear: 1991 },
      ],
    },
  },
  {
    result: {
      ...coastFireAnswerOf("found", 46),
      retired: false,
      successRate: 0.91,
      stopNowSuccessRate: 0.65,
      confidenceThreshold: 0.9,
      stopNowPenaltyAvoidedShortfallRate: 0,
      stopNowMedianPenaltyAvoidedShortfallPV: 0,
    },
    computedAt: "2026-01-01T00:00:00.000Z",
  },
);

describe("coast_fire meets the reading contract", () => {
  it("carries the Simulation's stop-today-fails over Baseline's already", async () => {
    expect(reading.verdict.kind).toBe("stopTodayFails");
    expect(contractBreaks(reading, await shapedBy(coastFire, reading))).toEqual(
      [],
    );
  });
});
