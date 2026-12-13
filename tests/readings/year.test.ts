/**
 * The year_detail tool carries the year reading's lead and sentence: with no Simulation run the
 * fixed-return plan leads and the page's not-run sentence goes along; with a run, the
 * Simulation leads with no sentence.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { yearDetail } from "@/server/tools/year-tool";
import {
  ASKED_YEAR,
  RETIREMENT_MONEY,
  RUN,
  yearDetailReadingFor,
} from "../fixtures/year-detail-reading";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { contractBreaks, shapedBy } from "./contract";

const ask = { year: ASKED_YEAR };

describe("year_detail meets the reading contract", () => {
  it("before any run, sends the fixed-return plan and the not-run sentence", async () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, null);
    const shaped = await shapedBy(yearDetail, reading, ask);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      leads: "baseline",
      pageSays: expect.stringContaining("Run button"),
      fixedReturnPlan: { value: { nominal: RETIREMENT_MONEY } },
      simulation: { absent: "notRun" },
    });
    expect(unexplainedFigures(shaped)).toEqual([]);
    // A plan-wide year carries every person's age.
    expect(shaped).toMatchObject({
      ages: {
        value: [
          { person: { untrusted: "Alex" }, age: 46 },
          { person: { untrusted: "Sam" }, age: 42 },
        ],
      },
      written: { untrusted: `${ASKED_YEAR} (Alex 46, Sam 42)` },
    });
  });

  it("with a run, the Simulation leads with its median, band and example runs in both dollars", async () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, RUN);
    const shaped = await shapedBy(yearDetail, reading, ask);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).not.toHaveProperty("pageSays");
    expect(shaped).toMatchObject({
      leads: "simulated",
      simulation: {
        median: { value: { today: 106_000, nominal: 110_000 } },
        band: {
          value: {
            low: { today: 96_000, nominal: 100_000 },
            high: { today: 116_000, nominal: 120_000 },
          },
        },
        lostMoneyShare: { value: 0.23 },
        exampleRuns: {
          value: {
            low: { today: 91_000, nominal: 95_000 },
            middle: { today: 107_000, nominal: 111_000 },
            high: { today: 121_000, nominal: 125_000 },
          },
        },
      },
    });
    expect(unexplainedFigures(shaped)).toEqual([]);
  });

  it("names the plan's years for a year outside them", async () => {
    const reading = yearDetailReadingFor(2090, RUN);
    const shaped = await shapedBy(yearDetail, reading, { year: 2090 });
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      ready: false,
      why: "outOfRange",
      firstYear: { value: 2030 },
      lastYear: { value: ASKED_YEAR },
    });
  });
});
