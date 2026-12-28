/**
 * The Coast FIRE reading: which answer leads, the verdict, whose age in which year and the
 * sentence, from Baseline's run and the Simulation's peek. Every surface words this reading.
 */
import { describe, it, expect } from "vitest";
import {
  coastFireReadingOf,
  type CoastFireBaselineRun as Baseline,
  type CoastFireRunPeek as Peek,
} from "@/lib/pure/retirement/coast-fire-reading";
import type { CoastFireAnswer } from "@/lib/pure/retirement/coast-fire";
import { coastFireAnswerOf } from "../../fixtures/coast-fire-answer";

const asOf = { year: 2026, age: 46 };

function baseline(
  status: CoastFireAnswer["status"],
  age: number | null,
  retired = false,
): Baseline {
  return {
    answer: {
      result: {
        ...coastFireAnswerOf(status, age),
        retired,
        endRetirementBalance: 0,
        sustainableWithdrawal: 0,
        projectedExpensesAtRetirement: 0,
        endRetirementBalanceToday: 0,
        sustainableWithdrawalToday: 52_000,
        projectedExpensesAtRetirementToday: 48_000,
        spendingYear: true,
      },
      notes: ["a setup note"],
    },
    plan: {
      asOf,
      people: [
        { name: "Alex", birthYear: asOf.year - asOf.age },
        { name: "Sam", birthYear: asOf.year - asOf.age + 3 },
      ],
    },
  };
}

function ran(
  status: CoastFireAnswer["status"],
  age: number | null,
  extra: { retired?: boolean; shortfallRate?: number; shortfall?: number } = {},
): Peek {
  return {
    result: {
      ...coastFireAnswerOf(status, age),
      retired: extra.retired ?? false,
      successRate: 0.93,
      stopNowSuccessRate: 0.8,
      confidenceThreshold: 0.9,
      stopNowPenaltyAvoidedShortfallRate: extra.shortfallRate ?? 0,
      stopNowMedianPenaltyAvoidedShortfallPV: extra.shortfall ?? 0,
    },
    computedAt: "2026-03-01T00:00:00.000Z",
  };
}

const notRun: Peek = { result: null, computedAt: null };

describe("coastFireReadingOf", () => {
  it("leads with Baseline's answer, marked as Baseline's, before the run", () => {
    const reading = coastFireReadingOf(baseline("found", 52), notRun);
    expect(reading.leads).toBe("baseline");
    expect(reading.verdict.kind).toBe("baseline");
    expect(reading.simulated).toEqual({ absent: "notRun" });
    expect(reading.when).toEqual({
      year: 2032,
      ages: [
        { person: "Alex", age: 52 },
        { person: "Sam", age: 49 },
      ],
      label: "2032 (Alex 52, Sam 49)",
    });
    expect(reading.today).toEqual({
      year: 2026,
      ages: [
        { person: "Alex", age: 46 },
        { person: "Sam", age: 43 },
      ],
      label: "2026 (Alex 46, Sam 43)",
    });
    expect(reading.sentence).toBe(
      "Fixed-return plan: contributions could stop in 2032 (Alex 52, Sam 49) and retirement would still work, on average returns (the Simulation can be stricter)",
    );
    expect(reading.notes).toEqual(["a setup note"]);
  });

  it("says 'today' for Baseline's 'already', never today's age", () => {
    const reading = coastFireReadingOf(baseline("already_coast", 46), notRun);
    expect(reading.when).toBe("today");
    expect(reading.sentence).toMatch(
      /^Fixed-return plan: contributions could stop today /,
    );
  });

  it("after the run, gives the later of the two years, unmarked", () => {
    const reading = coastFireReadingOf(baseline("found", 52), ran("found", 55));
    expect(reading.leads).toBe("simulated");
    expect(reading.sentence).toBe(
      "Contributions could stop in 2035 (Alex 55, Sam 52) and retirement would still work, on average returns and in the Simulation",
    );
    expect(reading.simulated).toMatchObject({
      status: "found",
      coastFireAge: 55,
      ranAt: "2026-03-01T00:00:00.000Z",
    });
    expect(reading.simulatedAnswer).toMatchObject({
      label: "2035 (Alex 55, Sam 52)",
    });
  });

  it("when the answers disagree, leads with stopping today failing and the Simulation's year", () => {
    const reading = coastFireReadingOf(
      baseline("already_coast", 46),
      ran("found", 48, { shortfallRate: 0.3, shortfall: 12_000 }),
    );
    expect(reading.verdict).toEqual({
      kind: "stopTodayFails",
      age: 48,
      shortfallToday: 12_000,
    });
    expect(reading.when).toMatchObject({ year: 2028 });
    expect(reading.sentence).toBe(
      "Stopping today fails in the Simulation; contributions could stop in 2028 (Alex 48, Sam 45)",
    );
    expect(reading.stopTodayGap).toEqual({ rate: 0.3, shortfallToday: 12_000 });
    // Each run's own answer stays readable beside the headline.
    expect(reading.baselineAnswer).toBe("today");
    expect(reading.simulatedAnswer).toMatchObject({
      year: 2028,
      label: "2028 (Alex 48, Sam 45)",
    });
  });

  it("says why it isn't reachable", () => {
    expect(
      coastFireReadingOf(baseline("found", 52), ran("unreachable", null))
        .sentence,
    ).toBe(
      "Your projection works on average returns, but not in the Simulation",
    );
    const retired = coastFireReadingOf(
      baseline("unreachable", null, true),
      ran("unreachable", null, { retired: true }),
    );
    expect(retired.sentence).toBe("Already retired: the plan doesn't pass");
    expect(retired.simulatedAnswer).toBe("retiredPlanFails");
    expect(retired.baselineAnswer).toBe("retiredPlanFails");
  });

  it("says a retiree's plan passes, never that stopping could be today", () => {
    const already = () => baseline("already_coast", 70, true);
    const before = coastFireReadingOf(already(), notRun);
    expect(before.verdict).toMatchObject({
      kind: "baseline",
      answer: "retiredPlanHolds",
    });
    expect(before.when).toBeNull();
    expect(before.baselineAnswer).toBe("retiredPlanHolds");
    expect(before.sentence).toBe(
      "Fixed-return plan: already retired, and the plan passes on average returns (the Simulation can be stricter)",
    );

    const after = coastFireReadingOf(
      already(),
      ran("already_coast", 70, { retired: true }),
    );
    expect(after.verdict.kind).toBe("retiredPlanHolds");
    expect(after.when).toBeNull();
    expect(after.simulatedAnswer).toBe("retiredPlanHolds");
    expect(after.sentence).toBe("Already retired: the plan passes");
  });

  it("says a retiree's plan doesn't pass when only the Simulation fails", () => {
    const reading = coastFireReadingOf(
      baseline("already_coast", 70, true),
      ran("unreachable", null, { retired: true }),
    );
    expect(reading.verdict).toEqual({
      kind: "notReachable",
      why: "retiredPlanFails",
    });
    expect(reading.sentence).toBe("Already retired: the plan doesn't pass");
  });

  it("gives a retiree no reason why stopping today fails", () => {
    const reading = coastFireReadingOf(
      baseline("already_coast", 70, true),
      ran("unreachable", null, {
        retired: true,
        shortfallRate: 0.3,
        shortfall: 12_000,
      }),
    );
    expect(reading.stopTodayGap).toBeNull();
  });

  it("says when the Simulation isn't set up", () => {
    const reading = coastFireReadingOf(baseline("found", 52), {
      result: null,
      computedAt: null,
      notConfigured: "no_presets",
    });
    expect(reading.simulated).toEqual({
      absent: "notConfigured",
      why: "no_presets",
    });
    expect(reading.leads).toBe("baseline");
  });

  it("tones a failing stop-today rate on the Simulation's scale, never green", () => {
    const toned = (
      status: CoastFireAnswer["status"],
      stopNowSuccessRate: number,
    ) => {
      const peek = ran(status, 55);
      const { simulated } = coastFireReadingOf(baseline("found", 52), {
        ...peek,
        result: { ...peek.result!, stopNowSuccessRate },
      });
      return "ranAt" in simulated ? simulated.stopNowTone : null;
    };
    expect([0.92, 0.75, 0.72].map((rate) => toned("found", rate))).toEqual([
      "amber",
      "amber",
      "red",
    ]);
    expect(toned("already_coast", 0.92)).toBe("green");
  });

  it("throws, rather than read a found age as none, with no plan first row", () => {
    expect(() =>
      coastFireReadingOf(
        { answer: { result: null, notes: [] } },
        ran("found", 55),
      ),
    ).toThrow("Coast FIRE age 55 has no plan first row");
  });

  it("has no answer and no sentence without a plan", () => {
    const reading = coastFireReadingOf(
      { answer: { result: null, notes: [] } },
      notRun,
    );
    expect(reading.leads).toBe("none");
    expect(reading.verdict).toEqual({ kind: "none" });
    expect(reading.sentence).toBe("");
    expect(reading.baseline).toEqual({ absent: "notConfigured", why: null });
  });
});
