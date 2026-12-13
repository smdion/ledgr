/**
 * The retirement_verdict tool carries the plan verdict reading's lead, verdict and sentence, on
 * plans whose halves disagree: the Projection holds while the Simulation is below the bar or
 * hasn't run.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { retirementVerdict } from "@/server/tools/verdict-tool";
import { planVerdictReadingFor } from "../fixtures/plan-verdict-reading";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { contractBreaks, shapedBy } from "./contract";

describe("retirement_verdict meets the reading contract", () => {
  it("carries the Simulation's needs-attention over a Projection that holds", async () => {
    const reading = planVerdictReadingFor(undefined, 0.87);
    const shaped = await shapedBy(retirementVerdict, reading);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      verdict: "needsAttention",
      projection: { holds: { value: true } },
      simulation: {
        meetsBar: { value: false },
        failure: { year: { value: 2048 } },
      },
    });
    expect(unexplainedFigures(shaped)).toEqual([]);
  });

  it("before any run, waits rather than calling a Projection that holds on track", async () => {
    const reading = planVerdictReadingFor(undefined, undefined);
    const shaped = await shapedBy(retirementVerdict, reading);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      verdict: "waitsForSimulation",
      simulation: {
        absent: "notRun",
        says: expect.stringContaining("Run button"),
      },
    });
    expect(JSON.stringify(shaped)).not.toMatch(/"onTrack"/);
  });
});
