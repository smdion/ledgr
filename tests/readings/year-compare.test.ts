/**
 * The year comparison reading: each year's net worth is Historical's own row for it, and the
 * chat's tool carries both years and the change. A year with no record is missing, never $0.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import {
  MORTGAGE_FROM_SCHEDULE,
  mortgageSourceSays,
  noFlowsSays,
  notClosedSays,
  YEAR_COMPARE_ROWS,
} from "@/lib/config/display-labels/year-compare-rows";
import * as schema from "@/lib/db/schema-sqlite";
import { roundToCents as cents, sumBy } from "@/lib/utils/math";
import type { Envelope } from "@/server/readings/envelope";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { readingTool } from "@/server/tools/reading-tools";
import { viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  couple,
  coupleWithRecords,
  LAST_YEAR,
  UNRECORDED_YEAR,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

const compare = readingTool("yearCompare");
const YEAR_BEFORE = UNRECORDED_YEAR;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
  vi.useRealTimers();
  clearSharedBuilds();
});

async function household(seed?: typeof coupleWithRecords) {
  const { caller, db, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  await seed?.(db);
  return caller;
}

const valuesOf = (envelope: Envelope, name: string) =>
  envelope.figures
    .filter((f) => f.key === `yearCompare.${name}`)
    .map((f) => [f.row, f.value]);

describe("compare_years meets the reading contract", () => {
  it("compares the two latest closed years on Historical's own net worth", async () => {
    const caller = await household(coupleWithRecords);
    const { history } = await caller.historical.computeSummary();
    const netWorthIn = (year: number) =>
      history.find((h) => h.year === year)!.netWorth;
    const reading = await caller.projection.readings.getYearCompare();
    expect(reading.pair).toEqual({
      earlier: { year: YEAR_BEFORE, state: "closed" },
      later: { year: LAST_YEAR, state: "closed" },
    });
    const [row] = reading.sections!.netWorth.rows;
    expect(row).toMatchObject({
      earlier: netWorthIn(YEAR_BEFORE),
      later: netWorthIn(LAST_YEAR),
    });

    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(valuesOf(envelope, "netWorth")).toEqual([
      [String(YEAR_BEFORE), row!.earlier],
      [String(LAST_YEAR), row!.later],
    ]);
    expect(valuesOf(envelope, "change")).toContainEqual([
      `Net worth: ${YEAR_BEFORE} and ${LAST_YEAR}`,
      row!.change,
    ]);
    expect(envelope.missing).toEqual([]);
  });

  it("splits a year's change into what moved it, with the mortgage's schedule", async () => {
    const caller = await household(coupleWithRecords);
    const { history } = await caller.historical.computeSummary();
    const [before, year] = [YEAR_BEFORE, LAST_YEAR].map((y) =>
      history.find((h) => h.year === y),
    );
    const paidDown = cents(before!.mortgageBalance - year!.mortgageBalance);
    expect(paidDown).toBeGreaterThan(0);
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, about } = reading.sections!.netWorth;
    const later = Object.fromEntries(rows.map((r) => [r.name, r.later]));
    expect(later).toEqual({
      netWorth: year!.netWorth,
      // Only the mortgage moved between the two year ends.
      yearChange: paidDown,
      saved: null,
      gains: null,
      debtPaidDown: paidDown,
      everythingElse: 0,
      mortgageBalance: year!.mortgageBalance,
      // Twelve payments of $1,896.20, less the principal they paid.
      mortgageInterest: cents(12 * 1896.2 - paidDown),
    });
    expect(rows.map((r) => r.label)).toContain(MORTGAGE_FROM_SCHEDULE);
    expect(about).toEqual([noFlowsSays(LAST_YEAR)]);
    // No year is recorded before the earlier one: no change, and never $0.
    const earlier = Object.fromEntries(rows.map((r) => [r.name, r.earlier]));
    expect(earlier).toMatchObject({
      yearChange: null,
      debtPaidDown: null,
      everythingElse: null,
    });
  });

  it("names an ended year that isn't closed, and a mortgage balance that is live", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date(2027, 0, 5, 12),
    });
    const caller = await household(async (db) => {
      await coupleWithRecords(db);
      const [account] = db.select().from(schema.performanceAccounts).all();
      db.insert(schema.accountPerformance)
        .values({
          year: 2026,
          performanceAccountId: account!.id,
          institution: "Example Funds",
          accountLabel: "401k",
          beginningBalance: "300000",
          totalContributions: "12000",
          yearlyGainLoss: "18000",
          endingBalance: "330000",
          parentCategory: "Retirement",
        })
        .run();
      db.update(schema.mortgageLoans)
        .set({ apiBalance: "250000", apiBalanceDate: "2027-01-02" })
        .run();
    });
    const { pair, sections } = await caller.projection.readings.getYearCompare({
      yearA: 2026,
      yearB: 2027,
    });
    expect(pair).toEqual({
      earlier: { year: 2026, state: "notClosed" },
      later: { year: 2027, state: "soFar" },
    });
    const { rows, about } = sections!.netWorth;
    expect(about).toEqual([
      notClosedSays(2026),
      mortgageSourceSays([LAST_YEAR, 2026], "schedule"),
      mortgageSourceSays([2027], "live"),
      noFlowsSays(2027),
    ]);
    const named = new Map(rows.map((r) => [r.name, r]));
    expect(named.get("saved")).toMatchObject({ earlier: 12_000, later: null });
    expect(named.get("gains")).toMatchObject({ earlier: 18_000, later: null });
    expect(named.get("mortgageBalance")).toMatchObject({
      label: YEAR_COMPARE_ROWS.mortgageBalance,
      later: 250_000,
    });
    for (const side of ["earlier", "later"] as const) {
      const parts = [
        "saved",
        "gains",
        "debtPaidDown",
        "homeValueChange",
        "everythingElse",
      ] as const;
      const sum = sumBy(parts, (name) => named.get(name)![side] ?? 0);
      expect(cents(sum)).toBe(named.get("yearChange")![side]);
    }
  });

  it("shows no debt, home or mortgage row to a household with none", async () => {
    const caller = await household(couple);
    const { sections } = await caller.projection.readings.getYearCompare();
    expect(sections!.netWorth.rows.map((r) => r.name)).toEqual([
      "netWorth",
      "yearChange",
      "saved",
      "gains",
      "everythingElse",
    ]);
    expect(sections!.netWorth.about).toEqual([]);
  });

  it("marks the year in progress so far", async () => {
    const caller = await household(coupleWithRecords);
    const { recorded } = await caller.projection.readings.getYearCompare();
    const current = recorded[0]!;
    expect(current.state).toBe("soFar");
    const years = { yearA: LAST_YEAR, yearB: current.year };
    const reading = await caller.projection.readings.getYearCompare(years);
    const envelope = (await shapedBy(compare, reading, { years })) as Envelope;
    expect(valuesOf(envelope, "netWorth").map(([row]) => row)).toEqual([
      String(LAST_YEAR),
      `${current.year} so far`,
    ]);
  });

  it("names a picked year with no record as missing, with no change", async () => {
    const caller = await household(coupleWithRecords);
    const years = { yearA: LAST_YEAR, yearB: 1999 };
    const reading = await caller.projection.readings.getYearCompare(years);
    expect(reading.sections!.netWorth.rows[0]).toMatchObject({
      earlier: null,
      change: null,
      changePercent: null,
    });
    const envelope = (await shapedBy(compare, reading, { years })) as Envelope;
    expect(valuesOf(envelope, "netWorth").map(([row]) => row)).toEqual([
      String(LAST_YEAR),
    ]);
    expect(valuesOf(envelope, "change")).toEqual([]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ key: "year", label: "1999" }),
    ]);
  });

  it("has nothing to compare with no accounts and no closed year", async () => {
    const caller = await household();
    const reading = await caller.projection.readings.getYearCompare();
    expect(reading).toMatchObject({ recorded: [], pair: null, sections: null });
    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toEqual([
      expect.objectContaining({ says: YEAR_COMPARE_WORDS.noYears }),
    ]);
  });

  it("refuses the same year twice", async () => {
    const caller = await household();
    await expect(
      caller.projection.readings.getYearCompare({ yearA: 2025, yearB: 2025 }),
    ).rejects.toThrow("Pick two different years.");
  });
});
