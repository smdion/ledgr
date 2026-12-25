/**
 * The stress_test envelope carries Projection Health's stress test table: the page's own
 * stress test query, with each row's growth range from the schedule the page's projection
 * response carries. With no Projection, it says so with no figures.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { returnTableRange } from "@/lib/pure/simulation/stress-test";
import { stressTestReadingOf } from "@/lib/pure/simulation/stress-test-reading";
import { STRESS_PLAN_ROW_LABEL } from "@/lib/config/display-labels/retirement-projection";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold } from "../baseline/seed";
import { HOUSEHOLDS } from "../baseline/households";
import { BASELINE_NOW } from "../baseline/router-suite";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { envelopeBreaks, shapedBy } from "./contract";

const tool = readingTool("stressTest");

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

describe("stress_test meets the reading contract", () => {
  it("serves the page's own stress test rows, with the growth range its table shows", async () => {
    const household = HOUSEHOLDS.find((h) => h.key === "el-h1")!;
    const { caller, cleanup } = await createTestCaller();
    try {
      const ids = await seedHousehold(caller, household);
      const selection = {
        contribution: ids.contributionProfile,
        salary: ids.salaryProfile,
      };
      const reading = await caller.projection.readings.getStressTest({
        selection,
      });
      // The page's path: its stress test query, and the schedule its projection response holds.
      const page = await caller.projection.computeStressTest({ selection });
      const projection = await caller.projection.computeProjection({
        selection,
      });
      if (!("returnRateSummary" in projection))
        throw new Error("no projection");
      const range = returnTableRange(projection.returnRateSummary.schedule)!;
      expect(range).not.toBeNull();
      if (reading.leads !== "baseline") throw new Error(reading.leads);

      // A row moves every rate by its shift, so its range moves by it too.
      const shown = (shift: number) => ({
        low: range.low + shift,
        high: range.high + shift,
      });
      expect(reading.rows).toEqual([
        {
          key: "plan",
          label: STRESS_PLAN_ROW_LABEL,
          growth: shown(0),
          firstYearRate: page.plan!.firstYearRate,
          nestEggToday: page.plan!.nestEggToday,
        },
        ...page.scenarios.map((s) => ({
          key: s.key,
          label: s.label,
          growth: shown(s.growthShift),
          firstYearRate: s.firstYearRate,
          nestEggToday: s.nestEggToday,
        })),
      ]);
      // A stress row moves every rate: Weak markets sits below the plan, Strong above.
      const rowOf = (key: string) => reading.rows.find((r) => r.key === key)!;
      const [plan, weak, strong] = ["plan", "weak", "strong"].map(rowOf);
      expect(weak!.growth!.low).toBeLessThan(plan!.growth!.low);
      expect(strong!.growth!.high).toBeGreaterThan(plan!.growth!.high);

      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelopeBreaks(reading, envelope)).toEqual([]);
      expect(envelope.answers.map((a) => [a.basis, a.leads])).toEqual([
        ["fixedReturns", true],
      ]);
      expect(envelope.pageSays?.text).toBe(reading.sentence);
      const planEgg = envelope.figures.find(
        (f) =>
          f.key === "stressTest.nestEgg" &&
          JSON.stringify(f.row).includes(STRESS_PLAN_ROW_LABEL),
      );
      expect(planEgg).toMatchObject({
        display: formatCurrency(page.plan!.nestEggToday!),
        dollars: { today: true },
      });
      const weakLow = envelope.figures.find(
        (f) =>
          f.key === "stressTest.growthLow" &&
          JSON.stringify(f.row).includes(weak!.label),
      );
      expect(weakLow?.display).toBe(formatPercent(weak!.growth!.low, 1));
      expect(unexplainedFigures(envelope)).toEqual([]);
    } finally {
      await cleanup();
    }
  }, 120_000);

  it("leaves out the plan's own row and every growth range with no rate table, as the table does", async () => {
    const run = {
      firstYearRate: null,
      nestEggToday: 400_000,
      sustainableWithdrawal: 16_000,
      failureAge: null,
    };
    const reading = stressTestReadingOf({
      runs: {
        plan: run,
        scenarios: [
          {
            key: "weak",
            label: "Weak markets",
            description: "",
            growthShift: -0.02,
            ...run,
          },
        ],
        notes: ["A setup note"],
      },
      notConfigured: null,
      schedule: [],
    });
    if (reading.leads !== "baseline") throw new Error(reading.leads);
    expect(reading.rows.map((r) => [r.key, r.growth])).toEqual([
      ["weak", null],
    ]);
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.figures.map((f) => f.key)).toEqual(["stressTest.nestEgg"]);
    expect(envelope.notes).toEqual([{ untrusted: "A setup note" }]);
  });

  it("names the Projection as not set up when it has no run", async () => {
    const { caller, cleanup } = await createTestCaller();
    try {
      const reading = await caller.projection.readings.getStressTest();
      expect(reading.verdict.kind).toBe("notSetUp");
      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelope.figures).toEqual([]);
      expect(envelope.missing).toMatchObject([
        { key: "projection", status: "notSetUp" },
      ]);
    } finally {
      await cleanup();
    }
  });
});
