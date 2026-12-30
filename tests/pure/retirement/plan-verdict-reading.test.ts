import { describe, it, expect } from "vitest";
import { PLAN_VERDICT_SENTENCES } from "@/lib/config/display-labels/plan-verdict-sentences";
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import {
  planVerdictReadingFor,
  projectionRows,
} from "../../fixtures/plan-verdict-reading";

describe("planVerdictReadingOf", () => {
  it("is on track only when the Projection holds and the Simulation clears the bar", () => {
    const reading = planVerdictReadingFor(undefined, 0.93);
    expect(reading).toMatchObject({
      leads: "simulated",
      verdict: { kind: "onTrack" },
      sentence: PLAN_VERDICT_SENTENCES.onTrack,
      baseline: { holds: true, failure: null, endYear: 2055 },
      simulated: { successRate: 0.93, meetsBar: true, bar: 0.9 },
    });
  });

  it("needs attention when the Projection holds but the Simulation is below the bar", () => {
    const reading = planVerdictReadingFor(undefined, 0.87);
    expect(reading.verdict.kind).toBe("needsAttention");
    expect(reading.simulated).toMatchObject({
      meetsBar: false,
      tone: "amber",
      failure: {
        year: 2048,
        ages: [
          { person: "Alex", age: 82 },
          { person: "Sam", age: 79 },
        ],
        reason: "depleted",
      },
    });
  });

  it("needs attention when the Projection runs out, whatever the Simulation says", () => {
    const reading = planVerdictReadingFor(80, 0.97);
    expect(reading.verdict.kind).toBe("needsAttention");
    expect(reading.baseline).toMatchObject({
      holds: false,
      failure: {
        year: 2046,
        ages: [
          { person: "Alex", age: 80 },
          { person: "Sam", age: 77 },
        ],
        reason: "depleted",
      },
    });
  });

  it("before any Simulation run, a Projection that holds waits: never on track from one half", () => {
    const reading = planVerdictReadingFor(undefined, undefined);
    expect(reading).toMatchObject({
      leads: "baseline",
      verdict: { kind: "waitsForSimulation" },
      simulated: { absent: "notRun" },
    });
  });

  it("the one bar is 0.90 exactly: 90% of trials passing is on track, 89.99% is not", () => {
    // RULES § How Ledgr calculates 12: one bar for the Simulation, 0.90.
    const atBar = planVerdictReadingFor(undefined, 0.9);
    expect(atBar.verdict.kind).toBe("onTrack");
    expect(atBar.simulated).toMatchObject({ meetsBar: true, tone: "green" });
    const under = planVerdictReadingFor(undefined, 0.8999);
    expect(under.verdict.kind).toBe("needsAttention");
    expect(under.simulated).toMatchObject({ meetsBar: false, tone: "amber" });
  });

  it("before any Simulation run, a Projection that runs out already needs attention", () => {
    expect(planVerdictReadingFor(80, undefined).verdict.kind).toBe(
      "needsAttention",
    );
  });

  it("names a Simulation that isn't set up, never pointing at a run", () => {
    const reading = planVerdictReadingOf(
      { result: projectionRows(), perPersonSettings: [] },
      { result: null, computedAt: null, notConfigured: "no_asset_classes" },
    );
    expect(reading).toMatchObject({
      leads: "baseline",
      verdict: { kind: "simulationNotSetUp" },
      simulated: { absent: "notConfigured", why: "no_asset_classes" },
    });
    expect(reading.sentence).not.toMatch(/Run/);
  });

  it("names a Projection that isn't set up", () => {
    const reading = planVerdictReadingOf(
      { result: null, notConfigured: "no_growth_choice" },
      { result: null, computedAt: null },
    );
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "notConfigured" },
      baseline: { absent: "notConfigured", why: "no_growth_choice" },
    });
  });
});
