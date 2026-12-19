/**
 * The retirement_verdict envelope carries the plan verdict reading's lead, verdict and sentence,
 * on plans whose halves disagree: the Projection holds while the Simulation is below the bar or
 * hasn't run.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { PLAN_VERDICT_SENTENCES } from "@/lib/config/display-labels/plan-verdict-sentences";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { planVerdictReadingFor } from "../fixtures/plan-verdict-reading";
import { envelopeBreaks, served, shapedBy } from "./contract";

const retirementVerdict = readingTool("planVerdict");

const ran = {
  status: "ran",
  ranAt: "2026-12-13T11:48:00.000Z",
  preset: "default",
} as const;
const shown = (envelope: Envelope) =>
  Object.fromEntries(envelope.figures.map((f) => [f.key, f.display]));

describe("retirement_verdict meets the reading contract", () => {
  it("carries the Simulation's needs-attention over a Projection that holds", async () => {
    const reading = planVerdictReadingFor(undefined, 0.87);
    const envelope = (await shapedBy(
      retirementVerdict,
      served(reading, ran),
    )) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.pageSays?.text).toBe(PLAN_VERDICT_SENTENCES.needsAttention);
    expect(shown(envelope)).toMatchObject({
      "planVerdict.holds": "Yes",
      "planVerdict.meetsBar": "No",
      "planVerdict.successRate": "87%",
      "planVerdict.simulatedFailureYear": "2048",
    });
    expect(shown(envelope)).toMatchObject({
      "planVerdict.lastRun": "12m ago",
    });
  });

  it("carries the reading's notes, so the chat says what the page says", async () => {
    const reading = planVerdictReadingFor(undefined, undefined, [
      UNREADABLE_SNAPSHOT_NOTE,
    ]);
    const envelope = (await shapedBy(
      retirementVerdict,
      served(reading),
    )) as Envelope;
    expect(envelope.notes.map((n) => n.untrusted)).toEqual([
      UNREADABLE_SNAPSHOT_NOTE,
    ]);
  });

  it("before any run, waits rather than calling a Projection that holds on track", async () => {
    const reading = planVerdictReadingFor(undefined, undefined);
    const envelope = (await shapedBy(
      retirementVerdict,
      served(reading),
    )) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.pageSays?.text).toBe(
      PLAN_VERDICT_SENTENCES.waitsForSimulation,
    );
    expect(envelope.answers.map((a) => a.basis)).toEqual(["fixedReturns"]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        status: "notRun",
        says: expect.stringContaining("Run button"),
      }),
    ]);
  });
});
