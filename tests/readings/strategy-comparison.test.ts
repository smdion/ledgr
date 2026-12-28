/**
 * The strategy_comparison envelope carries the Withdrawal Strategy Comparison table from the
 * comparison the page last ran, in today's dollars as the table's Today's $ toggle sums them.
 * With no cached run it says "not run" and never starts one.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { strategySummary } from "@/lib/pure/retirement/strategy-summary";
import { strategyComparisonReadingOf } from "@/lib/pure/retirement/strategy-comparison-reading";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold } from "../baseline/seed";
import { HOUSEHOLDS } from "../baseline/households";
import { BASELINE_NOW } from "../baseline/router-suite";
import { envelopeBreaks, shapedBy } from "./contract";

const tool = readingTool("strategyComparison");

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled"))),
  );
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("strategy_comparison meets the reading contract", () => {
  it("says not run until the page runs the comparison, then serves the page's own table", async () => {
    const household = HOUSEHOLDS.find((h) => h.key === "el-h1")!;
    const { caller, cleanup } = await createTestCaller();
    try {
      const ids = await seedHousehold(caller, household);
      const selection = {
        contribution: ids.contributionProfile,
        salary: ids.salaryProfile,
      };
      // Read twice: the reading writes no cache entry of its own.
      for (let i = 0; i < 2; i++) {
        const before = await caller.projection.readings.getStrategyComparison();
        expect(before.verdict.kind).toBe("notRun");
        const envelope = (await shapedBy(tool, before)) as Envelope;
        expect(envelope.answers).toEqual([]);
        expect(envelope.missing).toMatchObject([
          { key: "strategyComparison", status: "notRun" },
        ]);
      }

      const page = await caller.projection.computeStrategyComparison({
        selection,
      });
      if (!("retirementAge" in page)) throw new Error("no comparison");
      const meta = await caller.projection.getProjectionMetadata({
        selection,
      });
      if (!("settings" in meta)) throw new Error("no projection");
      const deflate = viewDeflator("real", {
        ...page,
        annualInflation: parseFloat(meta.settings.annualInflation),
      });

      const reading = await caller.projection.readings.getStrategyComparison();
      if (reading.leads !== "baseline") throw new Error(reading.leads);
      expect(reading.rows.map((r) => r.strategy)).toEqual(
        page.strategies.map((s) => s.strategy),
      );
      reading.rows.forEach((row, i) => {
        const s = page.strategies[i]!;
        expect(row.active).toBe(s.strategy === page.activeStrategy);
        expect(row.successRate).toBe(s.successRate);
        expect(row.stabilityRate).toBe(s.budgetStabilityRate);
        expect(row.fallsShort?.when.year ?? null).toBe(s.failureYear);
        const today = strategySummary(s.yearByYear, deflate);
        for (const [key, value] of Object.entries(today))
          expect(row.today[key as keyof typeof today]).toBeCloseTo(value, 6);
      });
      expect(reading.notes).toEqual(page.notes);

      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelopeBreaks(reading, envelope)).toEqual([]);
      expect(envelope.answers[0]).toMatchObject({
        basis: "fixedReturns",
        leads: true,
      });
      expect(envelope.figures.length).toBeGreaterThan(0);
      // Success and Stability carry when the cached comparison ran.
      expect(reading.run.status).toBe("ran");
      expect(
        envelope.figures.find((f) => f.key === "strategyComparison.lastRun"),
      ).toMatchObject({ basis: "simulation" });
      expect(
        envelope.figures
          .filter((f) => f.kind === "money")
          .every((f) => JSON.stringify(f.dollars) === '{"today":true}'),
      ).toBe(true);
    } finally {
      await cleanup();
    }
  }, 240_000);

  it("names the Projection as not set up when it has no run", async () => {
    const { caller, cleanup } = await createTestCaller();
    try {
      const reading = await caller.projection.readings.getStrategyComparison();
      expect(reading.verdict.kind).toBe("notSetUp");
      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelope.answers).toEqual([]);
      expect(envelope.missing).toMatchObject([
        { key: "projection", status: "notSetUp" },
      ]);
    } finally {
      await cleanup();
    }
  });

  it("names a falling-short year with every person's age and the table's reason", () => {
    const reading = strategyComparisonReadingOf(
      {
        kind: "ran",
        ranAt: "2050-01-01T00:00:00.000Z",
        comparison: {
          strategies: [
            {
              strategy: "fixed",
              shortLabel: "Fixed",
              failureYear: 2060,
              failureReason: "depleted",
              successRate: null,
              budgetStabilityRate: null,
              yearByYear: [
                {
                  year: 2050,
                  yearlyWithdrawal: 40_000,
                  yearlySpending: 50_000,
                  retirementBalance: 0,
                },
              ],
            },
          ],
          activeStrategy: "fixed",
          notConfigured: "no_presets",
          notes: [],
          planStart: { year: 2050, yearShareLeft: 1 },
          presetKey: "default",
        },
        annualInflation: 0,
        people: [{ name: "Alex", birthYear: 1990 }],
      },
      "2050-01-02T00:00:00.000Z",
    );
    // No Simulation set up: no run time to send.
    expect(reading.run).toEqual({ status: "notSetUp" });
    if (reading.leads !== "baseline") throw new Error(reading.leads);
    expect(reading.rows[0]).toMatchObject({
      active: true,
      fallsShort: {
        when: { year: 2060, label: "2060 (Alex 70)" },
        reason: "depleted",
      },
      today: { year1Spending: 50_000, legacy: 0 },
    });
  });
});
