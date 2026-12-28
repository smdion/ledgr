/** The engine CPU gates: paired +10%, and +15% per household against the last release. */
import { describe, expect, it } from "vitest";
import {
  msPerTrial,
  newestRelease,
  offTimingHost,
  pairedVerdict,
  releaseOrder,
  releaseVerdict,
  type Measured,
} from "../../../scripts/perf/engine-cpu";

const run = (a: number, b: number): Measured => ({
  "e2e-d": { cpuMs: a, trials: 200 },
  "e2e-b": { cpuMs: b, trials: 200 },
});
const rounds = (factors: number[]) =>
  factors.map((f) => ({
    base: run(1000, 1000),
    head: run(1000 * f, 1000 * f),
  }));

describe("pairedVerdict", () => {
  it("passes noise of a few percent", () => {
    expect(pairedVerdict(rounds([0.985, 1.046, 1.003, 1.012, 1.034])).ok).toBe(
      true,
    );
  });

  it("passes exactly +10% and fails just over it", () => {
    expect(pairedVerdict(rounds([1.1, 1.1, 1.1, 1.1, 1.1])).ok).toBe(true);
    expect(pairedVerdict(rounds([1.11, 1.11, 1.11, 1.11, 1.11])).ok).toBe(
      false,
    );
  });

  it("reads the median round, so one noisy round neither fails nor passes it", () => {
    expect(pairedVerdict(rounds([1.0, 1.0, 1.0, 1.9, 1.9])).ok).toBe(true);
    expect(pairedVerdict(rounds([1.2, 1.2, 1.2, 0.5, 0.5])).ok).toBe(false);
  });

  it("fails a 2x slowdown", () => {
    const verdict = pairedVerdict(rounds([2, 2, 2, 2, 2]));
    expect(verdict.ok).toBe(false);
    expect(verdict.lines.at(-1)).toContain("+100.0%");
  });

  it("sums the households, so the slowest household weighs most", () => {
    const one = [{ base: run(1000, 100), head: run(1150, 100) }];
    expect(pairedVerdict(one).ok).toBe(false);
  });
});

describe("msPerTrial", () => {
  it("takes each household's median ms per trial over the runs", () => {
    expect(
      msPerTrial([run(2400, 1000), run(2600, 1200), run(2500, 9000)]),
    ).toEqual({
      "e2e-d": 12.5,
      "e2e-b": 6,
    });
  });
});

describe("newestRelease", () => {
  it("reads versions as numbers and skips tags that aren't a release", () => {
    expect(
      newestRelease(["v0.9.9", "v0.12.0", "v0.12.1-rc1", "nightly", "v0.11.4"]),
    ).toBe("v0.12.0");
  });

  it("finds none where no tag is a release", () => {
    expect(newestRelease(["nightly", ""])).toBeUndefined();
  });
});

describe("releaseOrder", () => {
  it("alternates the last release and this tree, one run at a time", () => {
    expect(releaseOrder(3)).toEqual([
      "base",
      "head",
      "base",
      "head",
      "base",
      "head",
    ]);
  });
});

describe("offTimingHost", () => {
  it("lets the timing host run", () => {
    expect(offTimingHost("ledgr-test4")).toBeNull();
  });

  it("refuses any other host", () => {
    const verdict = offTimingHost("a-laptop");
    expect(verdict?.ok).toBe(false);
    expect(verdict?.lines[0]).toContain("not run");
  });
});

describe("releaseVerdict", () => {
  const runs = (a: number, b: number) => [run(a, b), run(a, b), run(a, b)];
  const last = runs(2400, 2000);

  it("passes up to +15% per household", () => {
    expect(releaseVerdict("v1.0.0", last, runs(2760, 1800)).ok).toBe(true);
  });

  it("fails one household over +15%", () => {
    const verdict = releaseVerdict("v1.0.0", last, runs(2400, 2320));
    expect(verdict.ok).toBe(false);
    expect(verdict.lines[1]).toBe(
      "e2e-b: 11.6 ms per trial, 10 at v1.0.0, +16.0%: FAILED",
    );
  });

  it("compares each household's median run, so one slow run doesn't fail it", () => {
    const head = [run(2400, 2000), run(9000, 9000), run(2400, 2000)];
    expect(releaseVerdict("v1.0.0", last, head).ok).toBe(true);
  });

  it("fails a household only one side measured", () => {
    const one = [{ "e2e-d": { cpuMs: 2400, trials: 200 } }];
    expect(releaseVerdict("v1.0.0", last, one).ok).toBe(false);
    expect(releaseVerdict("v1.0.0", one, last).ok).toBe(false);
  });

  it("fails when nothing was measured", () => {
    expect(releaseVerdict("v1.0.0", [{}], [{}]).ok).toBe(false);
  });
});
