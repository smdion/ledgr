/**
 * The nest_egg envelope carries the nest egg at retirement and the end balance as the Retirement
 * hero shows them: the Simulation's median and range leading once a run has a band at the age,
 * the fixed-return plan's figure beside them, and each one's reason when it's missing.
 */
/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  nestEggReadingOf,
  type NestEggBaseline,
  type NestEggPeek,
} from "@/lib/pure/retirement/nest-egg-reading";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { envelopeBreaks, served, shapedBy } from "./contract";

const nestEggTool = readingTool("nestEgg");

const row = (age: number, balance: number) => ({
  age,
  year: 2026 + age - 60,
  phase: "accumulation",
  retirementBalance: balance,
  individualAccountBalances: [],
  slots: [],
  sliceTotals: [
    {
      category: "401k",
      taxType: "preTax",
      parentCategory: "Retirement",
      balance,
      contribution: 0,
      employerMatch: 0,
      growth: 0,
      withdrawal: 0,
    },
  ],
  balanceByTaxType: { preTax: balance, taxFree: 0, hsa: 0, afterTax: 0 },
});
const baseline = {
  result: { projectionByYear: [row(60, 400_000), row(65, 500_000)] },
  settings: {
    retirementAge: 65,
    annualInflation: "0",
    planStart: { year: 2026, yearShareLeft: 1 },
  },
  perPersonSettings: [
    { name: "Alex", birthYear: 1966 },
    { name: "Sam", birthYear: 1969 },
  ],
} as unknown as NestEggBaseline;

const computedAt = "2026-12-13T11:48:00.000Z";
const band = { age: 65, year: 2031, p25: 450_000, p50: 610_000, p75: 820_000 };
const run = {
  result: { percentileBands: [band], today: { percentileBands: [band] } },
  computedAt,
} as unknown as NestEggPeek;
const noRun: NestEggPeek = { result: null, computedAt: null };
const ran = { status: "ran", ranAt: computedAt, preset: "default" } as const;

const envelopeFor = async (
  reading: ReturnType<typeof nestEggReadingOf>,
  state?: typeof ran,
) => (await shapedBy(nestEggTool, served(reading, state))) as Envelope;
const byKey = (envelope: Envelope) =>
  Object.fromEntries(envelope.figures.map((f) => [f.key, f]));

describe("nest_egg meets the reading contract", () => {
  it("leads with the Simulation's median and range; the fixed-return figure follows", async () => {
    const reading = nestEggReadingOf(baseline, run);
    const envelope = await envelopeFor(reading, ran);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(
      envelope.answers.map(({ basis, leads }) => ({ basis, leads })),
    ).toEqual([
      { basis: "simulation", leads: true },
      { basis: "fixedReturns", leads: false },
    ]);
    expect(byKey(envelope)).toMatchObject({
      "nestEgg.nestEggYear": { value: 2031 },
      "nestEgg.nestEgg": {
        value: 500_000,
        dollars: { today: true },
        label: "Nest Egg at Retirement",
        shownOn: { page: "Retirement", card: "Nest Egg at Retirement" },
      },
      "nestEgg.nestEggNominal": { value: 500_000, dollars: { yearOf: 2031 } },
      "nestEgg.nestEggMedian": { value: 610_000, basis: "simulation" },
      "nestEgg.nestEggLow": { value: 450_000 },
      "nestEgg.nestEggHigh": { value: 820_000 },
      "nestEgg.endBalance": {
        value: 500_000,
        shownOn: { page: "Retirement", card: "End Balance" },
      },
    });
    expect(envelope.missing).toEqual([]);
  });

  it("says the Simulation hasn't run, and keeps the fixed-return figures", async () => {
    const reading = nestEggReadingOf(baseline, noRun);
    const envelope = await envelopeFor(reading);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.answers.map((a) => a.basis)).toEqual(["fixedReturns"]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ key: "simulation", status: "notRun" }),
    ]);
  });

  it("sends the Peak Balance at fixed returns, each dollars at its own peak year", async () => {
    // At 5% inflation, 500k in 2031 is worth more today than 520k in 2032 (520k / 1.05 is
    // 495k), and 300k in 2033 is the plan's end: neither peak is the last year.
    const peaked = {
      ...baseline,
      result: {
        projectionByYear: [
          row(60, 100_000),
          row(65, 500_000),
          row(66, 520_000),
          row(67, 300_000),
        ],
      },
      settings: {
        retirementAge: 65,
        annualInflation: "0.05",
        planStart: { year: 2026, yearShareLeft: 1 },
      },
    } as unknown as NestEggBaseline;
    const reading = nestEggReadingOf(peaked, noRun);
    expect(reading.peak).toMatchObject({
      today: { year: 2031 },
      nominal: { year: 2032, balance: 520_000 },
    });
    const envelope = await envelopeFor(reading);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(byKey(envelope)).toMatchObject({
      "nestEgg.peakYear": { value: 2031 },
      "nestEgg.peakBalance": {
        value: reading.peak?.today.balance,
        dollars: { today: true },
        shownOn: { page: "Retirement", card: "Peak Balance" },
      },
      "nestEgg.peakBalanceNominal": {
        value: 520_000,
        dollars: { yearOf: 2032 },
      },
    });
  });

  it("names the missing Projection when there is none", async () => {
    const reading = nestEggReadingOf(
      { result: null, notConfigured: "no_growth_choice" },
      noRun,
    );
    const envelope = await envelopeFor(reading);
    expect(envelope.answers).toEqual([]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ key: "projection" }),
    ]);
  });
});
