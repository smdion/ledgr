/**
 * The retirement_withdrawal tool carries both of the withdrawal reading's figures under their
 * own names, on a plan where they differ, and each one's reason when it's missing.
 */
/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  withdrawalReadingOf,
  type WithdrawalBaseline,
  type WithdrawalPeek,
} from "@/lib/pure/retirement/withdrawal-reading";
import { retirementWithdrawal } from "@/server/tools/withdrawal-tool";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { carriedBreaks, shapedBy } from "./contract";

const baseline = (phase: "accumulation" | "decumulation") =>
  ({
    result: {
      projectionByYear: [
        { phase, year: 2026, age: 60, proRateFraction: 1, priceLevel: 1 },
      ],
      sustainableWithdrawal: 40_000,
    },
    perPersonSettings: [
      { name: "Alex", birthYear: 1966 },
      { name: "Sam", birthYear: 1969 },
    ],
  }) as unknown as WithdrawalBaseline;

const run = {
  result: { distributions: { sustainableWithdrawalPV: { median: 36_500 } } },
  computedAt: "2026-05-01T00:00:00.000Z",
} as unknown as WithdrawalPeek;
const noRun: WithdrawalPeek = { result: null, computedAt: null };

describe("retirement_withdrawal meets the reading contract", () => {
  it("carries year 1's withdrawal and the Simulation's median apart", async () => {
    const reading = withdrawalReadingOf(baseline("decumulation"), run);
    const shaped = await shapedBy(retirementWithdrawal, reading);
    expect(
      carriedBreaks(
        {
          sustainableWithdrawal: {
            year: 2026,
            nominal: 40_000,
            today: 40_000,
          },
          firstSpendingYear: {
            year: 2026,
            ages: [
              { person: "Alex", age: 60 },
              { person: "Sam", age: 57 },
            ],
            written: "2026 (Alex 60, Sam 57)",
          },
          simulated: {
            median: { today: 36_500 },
            ranAt: "2026-05-01T00:00:00.000Z",
          },
        },
        shaped,
      ),
    ).toEqual([]);
    expect(shaped).toMatchObject({
      sustainableWithdrawal: { label: "Sustainable withdrawal (before tax)" },
      simulated: {
        median: { label: "Simulated sustainable spending (median)" },
      },
    });
    expect(unexplainedFigures(shaped)).toEqual([]);
  });

  it("says the Simulation hasn't run, and keeps year 1's figure", async () => {
    const reading = withdrawalReadingOf(baseline("decumulation"), noRun);
    expect(await shapedBy(retirementWithdrawal, reading)).toMatchObject({
      sustainableWithdrawal: { value: { nominal: 40_000 } },
      simulated: {
        absent: "notRun",
        says: expect.stringContaining("Run button"),
      },
    });
  });

  it("has no median when no year spends, though a run exists", async () => {
    const reading = withdrawalReadingOf(baseline("accumulation"), run);
    expect(reading.simulated).toEqual({ absent: "noSpendingYear" });
    const shaped = await shapedBy(retirementWithdrawal, reading);
    expect(shaped).toMatchObject({
      sustainableWithdrawal: { absent: "noSpendingYear" },
      simulated: { absent: "noSpendingYear" },
    });
    expect(JSON.stringify(shaped)).not.toMatch(/36500|40000/);
  });
});
