/**
 * The contract harness itself: a tool that passes a reading through meets it,
 * and one that recomputes or drops a field doesn't.
 */
import { describe, it, expect } from "vitest";
import { z } from "zod/v4";
import type { ChatTool } from "@/server/tools/registry";
import { contractBreaks, shapedBy } from "./contract";

/** Baseline says today; the Simulation, which leads, says a later year. */
const reading = {
  leads: "simulated",
  verdict: { kind: "stopTodayFails" },
  when: {
    year: 2035,
    ages: [
      { person: "Alex", age: 55 },
      { person: "Sam", age: 51 },
    ],
    label: "2035 (Alex 55, Sam 51)",
  },
  sentence:
    "Stopping today fails in the Simulation; contributions could stop in 2035 (Alex 55, Sam 51)",
  baselineAnswer: "today",
};

type Read = typeof reading;

const toolOver = (shape: (out: Read) => unknown): ChatTool => ({
  name: "a_reading",
  description: "",
  input: z.strictObject({}),
  procedure: "projection.readings.getCoastFire",
  run: async (caller) => {
    const projection = Reflect.get(Object(caller), "projection") as {
      readings: { getCoastFire: () => Promise<Read> };
    };
    return shape(await projection.readings.getCoastFire());
  },
});

const passedThrough = (out: Read) => ({
  leads: out.leads,
  verdict: out.verdict.kind,
  when: {
    year: { value: out.when.year, means: "the year" },
    ages: {
      value: out.when.ages.map((p) => ({
        ...p,
        person: { untrusted: p.person },
      })),
      means: "everyone's age",
    },
    written: { untrusted: out.when.label },
  },
  pageSays: { untrusted: out.sentence },
});

describe("contractBreaks", () => {
  it("passes a tool that wraps the reading's values", async () => {
    const shaped = await shapedBy(toolOver(passedThrough), reading);
    expect(contractBreaks(reading, shaped)).toEqual([]);
  });

  it("names what a tool recomputes from the weaker answer or drops", async () => {
    const shaped = await shapedBy(
      toolOver((out) => ({
        ...passedThrough(out),
        leads: "baseline",
        verdict: "already",
        when: out.baselineAnswer,
        pageSays: undefined,
      })),
      reading,
    );
    expect(contractBreaks(reading, shaped).map((b) => b.split(":")[0])).toEqual(
      ["leads", "verdict", "when", "pageSays"],
    );
  });
});
