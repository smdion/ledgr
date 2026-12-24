import { describe, it, expect } from "vitest";
import {
  coastFireLabel,
  coastFireSimulatedNote,
} from "@/components/dashboard/coast-fire-label";
import { coastFireReadingFor as readingFor } from "../../fixtures/coast-fire-reading";

type Args = Parameters<typeof readingFor>;
const label = (...args: Args) => coastFireLabel(readingFor(...args));
const note = (...args: Args) => coastFireSimulatedNote(readingFor(...args));

const unreachable = { status: "unreachable" as const, age: null };
const retiredFails = { ...unreachable, retired: true };
const already = { status: "already_coast" as const, age: 46 };
const found = (age: number) => ({ status: "found" as const, age });

describe("coastFireLabel", () => {
  it("says a retiree's unreachable verdict is the plan failing", () => {
    expect(label(retiredFails, undefined)).toBe(
      "Already retired: the plan doesn't pass",
    );
  });

  it("says a retiree's plan passes, not that they are already Coast or there", () => {
    const retiredHolds = { ...already, retired: true };
    expect(label(retiredHolds, undefined)).toBe(
      "Fixed-return plan: already retired, and the plan passes",
    );
    expect(label(retiredHolds, retiredHolds)).toBe(
      "Already retired: the plan passes",
    );
    expect(note(retiredHolds, retiredHolds)).toBe(
      "(simulated: Already retired: the plan passes)",
    );
  });

  it("keeps 'Not reachable' for a household still working", () => {
    expect(label(unreachable, undefined)).toBe("Not reachable");
    expect(label(found(45), unreachable)).toBe("Not reachable");
  });

  it("marks Baseline's answer as Baseline's before the Simulation runs, as the card does", () => {
    expect(label(found(52), undefined)).toBe("Fixed-return plan: 2032");
    expect(label(already, undefined)).toBe("Fixed-return plan: already there");
  });

  it("words the combined answer once the Simulation has run", () => {
    expect(label(already, already)).toBe("Already there");
    expect(label(found(52), found(55))).toBe("2035");
    expect(label(already, found(48))).toBe("2028");
  });

  it("shows a dash when there is no answer", () => {
    expect(label(undefined, undefined)).toBe("—");
  });
});

describe("coastFireSimulatedNote", () => {
  it("says the Simulation hasn't run, or nothing when it isn't set up", () => {
    expect(note(found(52), undefined)).toBe("(simulated: not run yet)");
    expect(note(found(52), undefined, "no_presets")).toBe("");
  });

  it("gives the Simulation's own answer", () => {
    expect(note(found(52), found(58))).toBe("(simulated: 2038)");
    expect(note(found(52), unreachable)).toBe("(simulated: Not reachable)");
    expect(note(retiredFails, retiredFails)).toBe(
      "(simulated: Already retired: the plan doesn't pass)",
    );
  });
});
