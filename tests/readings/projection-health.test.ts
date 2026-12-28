/**
 * The projection_health envelope carries Projection Health's callouts: the list the page's
 * projection response carries, each under its card heading. With no Projection, it says so.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { PLAN_HEALTH_HEADINGS } from "@/lib/config/display-labels/retirement-projection";
import { projectionHealthReadingOf } from "@/lib/pure/retirement/plan-health-reading";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold } from "../baseline/seed";
import { HOUSEHOLDS } from "../baseline/households";
import { BASELINE_NOW } from "../baseline/router-suite";
import { envelopeBreaks, shapedBy } from "./contract";

const tool = readingTool("projectionHealth");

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

describe("projection_health meets the reading contract", () => {
  it("serves the callouts the page's projection response carries, in its order", async () => {
    const household = HOUSEHOLDS.find((h) => h.key === "el-h1")!;
    const { caller, cleanup } = await createTestCaller();
    try {
      const ids = await seedHousehold(caller, household);
      const selection = {
        contribution: ids.contributionProfile,
        salary: ids.salaryProfile,
      };
      const reading = await caller.projection.readings.getProjectionHealth({
        selection,
      });
      const page = await caller.projection.computeProjection({ selection });
      if (!("planHealth" in page)) throw new Error("no projection");
      if (reading.leads !== "baseline") throw new Error(reading.leads);
      expect(reading.callouts).toEqual(
        page.planHealth.callouts.map((c) => ({
          ...c,
          heading: PLAN_HEALTH_HEADINGS[c.kind],
        })),
      );
      expect(reading.callouts.length).toBeGreaterThan(0);

      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelopeBreaks(reading, envelope)).toEqual([]);
      expect(envelope.answers.map((a) => [a.basis, a.leads])).toEqual([
        ["fixedReturns", true],
      ]);
      expect(envelope.notes).toEqual(
        reading.callouts.map((c) => ({
          untrusted: `${c.heading}: ${c.message}`,
        })),
      );
      expect(envelope.figures).toEqual([]);
    } finally {
      await cleanup();
    }
  }, 120_000);

  it("sends no note when the card raises nothing", async () => {
    const reading = projectionHealthReadingOf([], null);
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.notes).toEqual([]);
  });

  it("names the Projection as not set up when it has no run", async () => {
    const { caller, cleanup } = await createTestCaller();
    try {
      const reading = await caller.projection.readings.getProjectionHealth();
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
});
