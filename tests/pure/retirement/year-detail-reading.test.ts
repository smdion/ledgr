/** The year reading: one year narrowed to the Retirement page's view, in today's and nominal
 *  dollars, beside the cached Simulation run's state. */
import { describe, expect, it } from "vitest";
import { yearDetailReadingOf } from "@/lib/pure/retirement/year-detail-reading";
import {
  ASKED_YEAR,
  BASELINE,
  RETIREMENT_MONEY,
  RUN,
  yearDetailReadingFor,
} from "../../fixtures/year-detail-reading";

describe("yearDetailReadingOf", () => {
  it("counts retirement money only, deflated by the date its year closes", () => {
    const { views } = yearDetailReadingFor(ASKED_YEAR, null);
    expect(views?.nominal.fixedReturnPlan).toBe(RETIREMENT_MONEY);
    expect(views?.today.fixedReturnPlan).toBeCloseTo(
      RETIREMENT_MONEY / 1.03 ** 2,
      6,
    );
    expect(
      yearDetailReadingFor(2030, null).views?.today.fixedReturnPlan,
    ).toBeCloseTo(RETIREMENT_MONEY / 1.03, 6);
  });

  it("before a run, the fixed-return plan leads with the not-run sentence", () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, null);
    expect(reading).toMatchObject({
      leads: "baseline",
      simulated: { absent: "notRun" },
      sentence: expect.stringContaining("Run button"),
    });
    expect(reading.views?.today.simulated).toBeNull();
  });

  it("with a run, the Simulation leads: today's band is the run's own", () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, RUN);
    expect(reading).toMatchObject({
      leads: "simulated",
      sentence: null,
      simulated: { ranAt: "2026-12-12T10:00:00.000Z" },
    });
    expect(reading.views?.today.simulated?.median).toBe(106_000);
    expect(reading.views?.nominal.simulated).toMatchObject({
      median: 110_000,
      band: { range: "p25-p75", low: 100_000, high: 120_000 },
    });
  });

  it("names a Simulation that isn't set up, with no Run-button sentence", () => {
    const reading = yearDetailReadingOf(
      BASELINE,
      { result: null, computedAt: null, notConfigured: "no_presets" },
      ASKED_YEAR,
    );
    expect(reading).toMatchObject({
      leads: "baseline",
      simulated: { absent: "notConfigured", why: "no_presets" },
      sentence: null,
    });
  });

  it("leads with nothing for a year outside the plan, or a plan not set up", () => {
    expect(yearDetailReadingFor(2090, RUN)).toMatchObject({
      leads: "none",
      baseline: {
        absent: "outOfRange",
        first: {
          year: 2030,
          ages: [
            { person: "Alex", age: 45 },
            { person: "Sam", age: 41 },
          ],
        },
        last: { year: ASKED_YEAR },
      },
      asOf: { year: 2030 },
      views: null,
    });
    const notSetUp = yearDetailReadingOf(
      { result: null, notConfigured: "no_growth_choice" },
      { result: null, computedAt: null },
      ASKED_YEAR,
    );
    expect(notSetUp).toMatchObject({
      leads: "none",
      baseline: { absent: "notConfigured", why: "no_growth_choice" },
    });
  });
});
