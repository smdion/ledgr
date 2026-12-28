/** The returns every Simulation trial expects: the median rate by age, never its own draws. */
import { describe, expect, it, vi } from "vitest";

const inputs = vi.hoisted(() => [] as ProjectionInput[]);
vi.mock("@/lib/pure/engine", async (original) => {
  const actual = await original<typeof import("@/lib/pure/engine")>();
  return {
    ...actual,
    calculateProjection: (input: ProjectionInput) => {
      inputs.push(input);
      return actual.calculateProjection(input);
    },
  };
});

import type { ProjectionInput } from "@/lib/pure/engine/types";
import { trialSetup } from "@/lib/pure/simulation/monte-carlo";
import { forecastReturnsOf } from "@/lib/pure/simulation/forecast-returns";
import { geometricMean } from "@/lib/pure/simulation/random";
import { shownReturnStats } from "@/lib/pure/simulation/shown-return";
import { runTrials } from "@/lib/pure/simulation/trial-run";
import {
  makeMCInput,
  makeTrinityInput,
  trinityHorizon,
} from "../../benchmarks/benchmark-helpers";

const engineInput = makeTrinityInput({
  currentAge: 60,
  ...trinityHorizon(20),
  inflationRate: 0.03,
  returnRates: [
    { label: "Age 60", rate: 0.06 },
    { label: "Age 70", rate: 0.04 },
  ],
});
const base = makeMCInput(engineInput, { numTrials: 3 });

describe("forecastReturnsOf", () => {
  it("centred, is the line the run is centred on", () => {
    const forecast = forecastReturnsOf(
      trialSetup({ ...base, centreRates: engineInput.returnRates }, []),
    );
    expect(forecast.get(60)).toBeCloseTo(0.06, 12);
    expect(forecast.get(69)).toBeCloseTo(0.06, 12);
    expect(forecast.get(70)).toBeCloseTo(0.04, 12);
  });

  it("uncentred, is the mix's own rate as the Simulation card shows it", () => {
    const forecast = forecastReturnsOf(trialSetup(base, []));
    for (const age of [60, 75]) {
      const { expectedReturn, volatility } = shownReturnStats({
        ...base,
        age,
        inflationRate: engineInput.inflationRate,
      });
      expect(forecast.get(age)).toBeCloseTo(
        geometricMean(expectedReturn, volatility),
        12,
      );
    }
  });

  it("stays inside the run's clamp", () => {
    const line = [{ label: "Age 60", rate: -1 }];
    const setup = trialSetup({ ...base, centreRates: line }, []);
    expect(forecastReturnsOf(setup).get(60)).toBe(setup.clampMin);
  });

  it("is the same in every trial, and the plan's own run has none", () => {
    inputs.length = 0;
    const setup = trialSetup(base, []);
    runTrials(setup, undefined);
    const [plan, ...trials] = inputs;
    expect(plan!.forecastReturns).toBeUndefined();
    expect(trials).toHaveLength(3);
    for (const trial of trials)
      expect(trial.forecastReturns).toEqual(forecastReturnsOf(setup));
    expect(trials[0]!.returnRates).not.toEqual(trials[1]!.returnRates);
  });
});
