/**
 * The coast_fire envelope carries the Coast FIRE reading's lead, verdict, when and sentence,
 * on a plan whose answers disagree: Baseline says today, the Simulation says stopping today fails.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { coastFireReadingOf } from "@/lib/pure/retirement/coast-fire-reading";
import { readingTool } from "@/server/tools/reading-tools";
import { coastFireAnswerOf } from "../fixtures/coast-fire-answer";
import { SIMULATION_NOT_RUN } from "@/lib/config/display-labels/plan-verdict-sentences";
import { NO_SPENDING_YEAR } from "@/lib/config/display-labels/coast-fire-sentences";
import type { Envelope } from "@/server/readings/envelope";
import { envelopeBreaks, served, shapedBy } from "./contract";

const coastFire = readingTool("coastFire");

const baselineRun = {
  answer: {
    result: {
      ...coastFireAnswerOf("already_coast", 39),
      retired: false,
      spendingYear: true,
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
};

const reading = coastFireReadingOf(baselineRun, {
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
});

describe("coast_fire meets the reading contract", () => {
  it("carries the Simulation's stop-today-fails over Baseline's today, side by side", async () => {
    expect(reading.verdict.kind).toBe("stopTodayFails");
    const run = {
      status: "ran",
      ranAt: "2026-01-01T00:00:00.000Z",
      preset: "default",
    } as const;
    const envelope = (await shapedBy(
      coastFire,
      served(reading, run),
    )) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    const [simulated, fixed] = envelope.answers;
    const year = (id: string | undefined) =>
      envelope.figures.find((f) => f.id === id);
    expect(simulated).toMatchObject({ basis: "simulation", leads: true });
    expect(year(simulated?.figures[0])).toMatchObject({
      display: "2033",
      ages: [{ age: 46 }, { age: 42 }],
    });
    expect(fixed).toMatchObject({ basis: "fixedReturns", leads: false });
    expect(year(fixed?.figures[0])).toMatchObject({
      key: "coastFire.fixedToday",
      display: "2026",
    });
    expect(envelope.missing).toEqual([]);
  });

  it("a retired plan that fails has no spending year: sends Missing, never a reference figure beside $0", async () => {
    const noYear = coastFireReadingOf(
      {
        ...baselineRun,
        answer: {
          ...baselineRun.answer,
          result: {
            ...baselineRun.answer.result,
            ...coastFireAnswerOf("unreachable", null),
            retired: true,
            spendingYear: false,
          },
        },
      },
      { result: null, computedAt: null },
    );
    const envelope = (await shapedBy(coastFire, served(noYear))) as Envelope;
    expect(envelopeBreaks(noYear, envelope)).toEqual([]);
    const keys = envelope.figures.map((f) => f.key);
    expect(keys).not.toContain("coastFire.sustainableWithdrawal");
    expect(keys).not.toContain("coastFire.spendingAtRetirement");
    expect(envelope.missing).toContainEqual(
      expect.objectContaining({
        key: "sustainableWithdrawal",
        status: "unavailable",
        says: NO_SPENDING_YEAR,
        enterOn: expect.objectContaining({
          page: "Profiles",
          card: "Projection Assumptions",
        }),
      }),
    );
  });

  it("before any run, sends the fixed-return answer and says where the Simulation runs", async () => {
    const notRun = coastFireReadingOf(baselineRun, {
      result: null,
      computedAt: null,
    });
    const envelope = (await shapedBy(coastFire, served(notRun))) as Envelope;
    expect(envelopeBreaks(notRun, envelope)).toEqual([]);
    expect(envelope.answers.map((a) => a.basis)).toEqual(["fixedReturns"]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        status: "notRun",
        says: SIMULATION_NOT_RUN,
        enterOn: expect.objectContaining({ field: "Run" }),
      }),
    ]);
  });
});
