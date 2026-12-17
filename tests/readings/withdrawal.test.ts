/**
 * The retirement_withdrawal envelope carries both of the withdrawal reading's figures under their
 * own names and bases, on a plan where they differ, and each one's reason when it's missing.
 */
/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { RETIREMENT_CARD_TEXT } from "@/lib/config/display-labels/dashboard";
import { SUSTAINABLE_WITHDRAWAL_LABEL } from "@/lib/config/display-labels/withdrawal";
import {
  withdrawalReadingOf,
  type WithdrawalBaseline,
  type WithdrawalPeek,
} from "@/lib/pure/retirement/withdrawal-reading";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { served, shapedBy } from "./contract";

const retirementWithdrawal = readingTool("withdrawal");

const PEOPLE = [
  { name: "Alex", birthYear: 1966 },
  { name: "Sam", birthYear: 1969 },
];
const baseline = (
  phase: "accumulation" | "decumulation",
  notes: string[] = [],
) =>
  ({
    result: {
      projectionByYear: [
        { phase, year: 2026, age: 60, proRateFraction: 1, priceLevel: 1.25 },
      ],
      sustainableWithdrawal: 40_000,
    },
    perPersonSettings: PEOPLE,
    notes,
  }) as unknown as WithdrawalBaseline;

const computedAt = "2026-12-13T11:48:00.000Z";
const run = {
  result: { distributions: { sustainableWithdrawalPV: { median: 36_500 } } },
  computedAt,
} as unknown as WithdrawalPeek;
const noRun: WithdrawalPeek = { result: null, computedAt: null };
const ran = { status: "ran", ranAt: computedAt, preset: "default" } as const;

const envelopeFor = async (
  reading: ReturnType<typeof withdrawalReadingOf>,
  state?: typeof ran,
) => (await shapedBy(retirementWithdrawal, served(reading, state))) as Envelope;
const byKey = (envelope: Envelope) =>
  Object.fromEntries(envelope.figures.map((f) => [f.key, f]));

describe("retirement_withdrawal meets the reading contract", () => {
  it("names year 1's withdrawal as the Dashboard row does", () => {
    expect(RETIREMENT_CARD_TEXT.withdrawal).toBe(SUSTAINABLE_WITHDRAWAL_LABEL);
  });

  it("leads with year 1's withdrawal, and the Simulation's median follows", async () => {
    const envelope = await envelopeFor(
      withdrawalReadingOf(baseline("decumulation"), run),
      ran,
    );
    const ages = [
      { person: { untrusted: "Alex" }, age: 60 },
      { person: { untrusted: "Sam" }, age: 57 },
    ];
    expect(envelope.asOf).toEqual({ year: 2026, ages });
    expect(
      envelope.answers.map(({ basis, leads }) => ({ basis, leads })),
    ).toEqual([
      { basis: "fixedReturns", leads: true },
      { basis: "simulation", leads: false },
    ]);
    const figures = byKey(envelope);
    expect(figures).toMatchObject({
      "withdrawal.firstSpendingYear": { value: 2026, ages },
      "withdrawal.yearOne": {
        value: 32_000,
        display: "$32,000.00",
        dollars: { today: true },
        label: SUSTAINABLE_WITHDRAWAL_LABEL,
      },
      "withdrawal.yearOneNominal": {
        value: 40_000,
        dollars: { yearOf: 2026 },
      },
      "withdrawal.simulatedMedian": {
        value: 36_500,
        basis: "simulation",
        label: "Simulated sustainable withdrawal (median, before tax)",
        shownOn: { page: "printed report", card: "Executive Summary" },
      },
      "withdrawal.lastRun": {
        display: "12m ago",
        label: "Simulated, last run",
        basis: "simulation",
      },
    });
    expect(envelope.missing).toEqual([]);
  });

  it("says the Simulation hasn't run, and keeps year 1's figure", async () => {
    const envelope = await envelopeFor(
      withdrawalReadingOf(baseline("decumulation"), noRun),
    );
    expect(envelope.answers.map((a) => a.basis)).toEqual(["fixedReturns"]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        key: "simulation",
        status: "notRun",
        says: expect.stringContaining("Run button"),
      }),
    ]);
  });

  it("has neither figure when no year spends, though a run exists", async () => {
    const reading = withdrawalReadingOf(baseline("accumulation"), run);
    expect(reading.simulated).toBeNull();
    const envelope = await envelopeFor(reading, ran);
    expect(envelope.answers).toEqual([]);
    // Only the plan's own year and its ages, which every reading with a plan year sends.
    const keys = new Set(envelope.figures.map((f) => f.key));
    expect(keys).toEqual(new Set(["withdrawal.asOf", "withdrawal.age"]));
    expect(envelope.missing).toEqual([
      expect.objectContaining({
        key: "sustainableWithdrawal",
        status: "unavailable",
      }),
    ]);
  });

  it("carries the reading's notes, so the chat says what the page says", async () => {
    const envelope = await envelopeFor(
      withdrawalReadingOf(
        baseline("decumulation", [UNREADABLE_SNAPSHOT_NOTE]),
        noRun,
      ),
    );
    expect(envelope.notes.map((n) => n.untrusted)).toEqual([
      UNREADABLE_SNAPSHOT_NOTE,
    ]);
  });
});
