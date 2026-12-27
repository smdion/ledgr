/**
 * The year comparison reading: each year's net worth is Historical's own row for it, and the
 * chat's tool carries both years and the change. A year with no record is missing, never $0.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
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
    expect(valuesOf(envelope, "netWorthChange")).toEqual([
      [`${YEAR_BEFORE} and ${LAST_YEAR}`, row!.change],
    ]);
    expect(envelope.missing).toEqual([]);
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
    expect(valuesOf(envelope, "netWorthChange")).toEqual([]);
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
