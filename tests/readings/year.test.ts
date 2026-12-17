/**
 * The year_detail envelope carries the year reading's lead and sentence: with no Simulation run
 * the fixed-return plan leads and the page's not-run sentence goes along; with a run, the
 * Simulation leads with no sentence. A year the run has no band for sends a Missing.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { yearDetailReadingOf } from "@/lib/pure/retirement/year-detail-reading";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import {
  ASKED_YEAR,
  BASELINE,
  RETIREMENT_MONEY,
  RUN,
  yearDetailReadingFor,
} from "../fixtures/year-detail-reading";
import { envelopeBreaks, served, shapedBy } from "./contract";

const yearDetail = readingTool("year");
const ran = {
  status: "ran",
  ranAt: "2026-12-12T10:00:00.000Z",
  preset: "default",
} as const;

const envelopeFor = async (
  reading: ReturnType<typeof yearDetailReadingFor>,
  year: number,
  state?: typeof ran,
) => (await shapedBy(yearDetail, served(reading, state), { year })) as Envelope;
const valueOf = (envelope: Envelope, name: string) =>
  envelope.figures.find((f) => f.key === `year.${name}`)?.value;

describe("year_detail meets the reading contract", () => {
  it("before any run, sends the fixed-return plan and the not-run sentence", async () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, null);
    const envelope = await envelopeFor(reading, ASKED_YEAR);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.pageSays?.text).toContain("Run button");
    expect(envelope.answers.map((a) => a.basis)).toEqual(["fixedReturns"]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ key: "simulation", status: "notRun" }),
    ]);
    const nominal = envelope.figures.find(
      (f) => f.key === "year.fixedReturnPlanNominal",
    );
    expect(nominal).toMatchObject({
      value: RETIREMENT_MONEY,
      dollars: { yearOf: ASKED_YEAR },
      means: expect.stringContaining("Portfolio money left out"),
    });
    // A plan-wide year carries every person's age.
    expect(envelope.figures.find((f) => f.key === "year.year")).toMatchObject({
      value: ASKED_YEAR,
      ages: [
        { person: { untrusted: "Alex" }, age: 46 },
        { person: { untrusted: "Sam" }, age: 42 },
      ],
    });
    expect(valueOf(envelope, "returnRate")).toBe(0.06);
    expect(
      envelope.figures.find((f) => f.key === "year.returnRate")?.display,
    ).toBe("6.0%");
  });

  it("with a run, the Simulation leads with its median, band and example runs in both dollars", async () => {
    const reading = yearDetailReadingFor(ASKED_YEAR, RUN);
    const envelope = await envelopeFor(reading, ASKED_YEAR, ran);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.pageSays).toBeUndefined();
    expect(envelope.answers.map((a) => a.basis)).toEqual([
      "simulation",
      "fixedReturns",
    ]);
    expect(envelope.missing).toEqual([]);
    expect(
      Object.fromEntries(
        [
          "median",
          "medianNominal",
          "bandLow",
          "bandLowNominal",
          "bandHigh",
          "bandHighNominal",
          "runLow",
          "runMiddleNominal",
          "negativeReturnShare",
          "returnDrawn",
        ].map((name) => [name, valueOf(envelope, name)]),
      ),
    ).toEqual({
      median: 106_000,
      medianNominal: 110_000,
      bandLow: 96_000,
      bandLowNominal: 100_000,
      bandHigh: 116_000,
      bandHighNominal: 120_000,
      runLow: 91_000,
      runMiddleNominal: 111_000,
      negativeReturnShare: 0.23,
      returnDrawn: 0.065,
    });
  });

  it("sends a Missing for a year the run has no band for", async () => {
    const reading = yearDetailReadingFor(2030, RUN);
    const envelope = await envelopeFor(reading, 2030, ran);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.answers).toMatchObject([
      { basis: "fixedReturns", leads: true },
    ]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        key: "simulationYear",
        status: "unavailable",
      }),
    ]);
  });

  it("names the plan's years for a year outside them", async () => {
    const reading = yearDetailReadingFor(2090, RUN);
    const envelope = await envelopeFor(reading, 2090, ran);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.answers).toEqual([]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ key: "year", status: "unavailable" }),
    ]);
    expect(valueOf(envelope, "firstYear")).toBe(2030);
    expect(valueOf(envelope, "lastYear")).toBe(ASKED_YEAR);
  });

  it("carries the reading's notes, so the chat says what the page says", async () => {
    const reading = yearDetailReadingOf(
      { ...BASELINE, notes: [UNREADABLE_SNAPSHOT_NOTE] },
      { result: null, computedAt: null },
      ASKED_YEAR,
    );
    const envelope = await envelopeFor(reading, ASKED_YEAR);
    expect(envelope.notes.map((n) => n.untrusted)).toEqual([
      UNREADABLE_SNAPSHOT_NOTE,
    ]);
  });
});
