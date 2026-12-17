import { describe, it, expect } from "vitest";
import {
  fixedReturnLabel,
  coastFireRunPending,
  simulationLineRun,
  viewSimulation,
  type ProjectionView,
} from "@/components/retirement-projection/simulation-line-view";

const run = { deterministicProjection: { projectionByYear: [] } };

describe("simulationLineRun", () => {
  const mainRun = { deterministicProjection: { projectionByYear: [] } };
  const main = {
    run: mainRun,
    chartRun: mainRun,
    chartRunIsPreview: false,
    inputs: undefined,
  };

  it.each<[ProjectionView, boolean]>([
    ["baseline", false],
    ["coastFire", true],
    ["coastFireToday", true],
    ["coastFireCustom", true],
  ])("the %s view with its run: %s", (view, expected) => {
    const shown = viewSimulation(view, run, main);
    expect(simulationLineRun(shown)).toBe(expected ? run : null);
    expect(fixedReturnLabel(shown)).toBe(
      expected ? "Fixed-return plan (median rate)" : "Fixed-return plan",
    );
  });

  it.each<ProjectionView>([
    "baseline",
    "coastFire",
    "coastFireToday",
    "coastFireCustom",
  ])("the %s view without its run reads the main projection", (view) => {
    for (const absent of [null, undefined]) {
      const shown = viewSimulation(view, absent, main);
      expect(simulationLineRun(shown)).toBeNull();
      expect(fixedReturnLabel(shown)).toBe("Fixed-return plan");
    }
  });
});

describe("viewSimulation", () => {
  const main = {
    run: "main",
    chartRun: "prefetch",
    chartRunIsPreview: true,
    inputs: "main preset",
  };

  it("the baseline view shows the main run, the chart's with the prefetch, labelled a preview", () => {
    expect(viewSimulation("baseline", "own", main)).toEqual({
      ...main,
      readsOwn: false,
    });
  });

  it.each<ProjectionView>(["coastFire", "coastFireToday", "coastFireCustom"])(
    "the %s view shows only its own run, never a preview, no inputs, and none until it is here",
    (view) => {
      expect(viewSimulation(view, "own", main)).toEqual({
        run: "own",
        chartRun: "own",
        chartRunIsPreview: false,
        inputs: undefined,
        readsOwn: true,
      });
      for (const absent of [null, undefined])
        expect(viewSimulation(view, absent, main)).toEqual({
          run: null,
          chartRun: null,
          chartRunIsPreview: false,
          inputs: undefined,
          readsOwn: true,
        });
    },
  );
});

describe("coastFireRunPending", () => {
  const idle = { data: undefined, isFetching: false, isError: false };
  const done = { data: { result: null }, isFetching: false, isError: false };
  const engineRan = { isError: false, isFetching: false };

  it.each<ProjectionView>(["coastFire", "coastFireToday"])(
    "the %s view waits for the run: before it starts, while it runs, never once it is here",
    (view) => {
      expect(coastFireRunPending(view, idle, engineRan)).toBe(true);
      expect(
        coastFireRunPending(view, { ...idle, isFetching: true }, engineRan),
      ).toBe(true);
      // A new input's run, with the last result as placeholder data.
      expect(
        coastFireRunPending(view, { ...done, isFetching: true }, engineRan),
      ).toBe(true);
      expect(coastFireRunPending(view, done, engineRan)).toBe(false);
      // A failed run doesn't leave the chart waiting.
      expect(
        coastFireRunPending(view, { ...idle, isError: true }, engineRan),
      ).toBe(false);
    },
  );

  it.each<ProjectionView>(["coastFire", "coastFireToday"])(
    "the %s view doesn't wait once the engine run ended in failure, since the run then never starts",
    (view) => {
      expect(
        coastFireRunPending(view, idle, { isError: true, isFetching: false }),
      ).toBe(false);
      // The engine is trying again, so the run can still start.
      expect(
        coastFireRunPending(view, idle, { isError: true, isFetching: true }),
      ).toBe(true);
    },
  );

  it.each<ProjectionView>(["baseline", "coastFireCustom"])(
    "the %s view never waits on the Coast FIRE run",
    (view) => {
      expect(coastFireRunPending(view, idle, engineRan)).toBe(false);
      expect(
        coastFireRunPending(view, { ...idle, isFetching: true }, engineRan),
      ).toBe(false);
    },
  );
});
