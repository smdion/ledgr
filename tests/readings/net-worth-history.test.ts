/**
 * The net worth reading is the history the Trends page's charts and Year-over-Year History
 * read, change included. The tool sends every year's net worth and change, and one year's
 * every part; a year with no row is missing, never zero.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  coupleWithRecords,
  LAST_YEAR,
  LAST_YEAR_TAXES,
  UNRECORDED_YEAR,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

const history = readingTool("netWorthHistory");

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

async function household() {
  const opened = await createTestCaller(viewerSession);
  cleanups.push(opened.cleanup);
  await coupleWithRecords(opened.db);
  return opened.caller;
}

describe("net_worth_history meets the reading contract", () => {
  it("serves the page's years and changes, every year's headline and the latest year's parts", async () => {
    const caller = await household();
    const page = await caller.netWorth.listHistory();
    const reading = await caller.projection.readings.getNetWorthHistory();
    expect(reading.years).toEqual(page.years);

    const envelope = (await shapedBy(history, reading)) as Envelope;
    const of = (key: string) =>
      envelope.figures.filter((f) => f.key === `netWorthHistory.${key}`);
    expect(of("netWorth").map((f) => [f.row, f.value])).toEqual(
      [...page.years]
        .sort((a, b) => a.year - b.year)
        .map((y) => [String(y.year), y.netWorth]),
    );
    const last = page.years.find((y) => y.year === LAST_YEAR)!;
    expect(of("change").find((f) => f.row === String(LAST_YEAR))?.value).toBe(
      last.change,
    );
    // The parts are the latest year's alone.
    const latest = Math.max(...page.years.map((y) => y.year));
    expect(of("allAccounts")).toEqual([
      expect.objectContaining({
        row: String(latest),
        dollars: { yearOf: latest },
      }),
    ]);
    // Nobody entered cash, so it is absent, never $0.
    expect(of("cash")).toEqual([]);
    // Taxes are recorded for one year; each year without them is missing, never $0.
    expect(of("taxesPaid").map((f) => [f.row, f.value])).toEqual([
      [String(LAST_YEAR), LAST_YEAR_TAXES],
    ]);
    expect(
      envelope.missing.filter((m) => m.key === "taxesPaid").map((m) => m.label),
    ).toEqual(expect.arrayContaining([`Taxes paid in ${UNRECORDED_YEAR}`]));
  });

  it("names a year's unknown gross income as missing, never as $0", async () => {
    // An admin: only they edit the Historical page.
    const { caller, db, cleanup } = await createTestCaller();
    cleanups.push(cleanup);
    await coupleWithRecords(db);
    await caller.historical.update({
      year: LAST_YEAR,
      fields: { grossIncome: null },
    });
    const asked = await caller.projection.readings.getNetWorthHistory({
      year: LAST_YEAR,
    });
    const envelope = (await shapedBy(history, asked, {
      year: LAST_YEAR,
    })) as Envelope;
    expect(
      envelope.figures.filter((f) => f.key === "netWorthHistory.grossIncome"),
    ).toEqual([]);
    expect(envelope.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: "grossIncome",
          status: "notEntered",
          says: `Gross income in ${LAST_YEAR} isn't recorded; the Historical page enters it.`,
        }),
      ]),
    );
  });

  it("sends a year asked for in full, and says so when it has no row", async () => {
    const caller = await household();
    const asked = await caller.projection.readings.getNetWorthHistory({
      year: LAST_YEAR,
    });
    const envelope = (await shapedBy(history, asked, {
      year: LAST_YEAR,
    })) as Envelope;
    expect(
      envelope.figures.find((f) => f.key === "netWorthHistory.cash"),
    ).toMatchObject({ row: String(LAST_YEAR) });

    const none = await caller.projection.readings.getNetWorthHistory({
      year: 1999,
    });
    const missing = (await shapedBy(history, none)) as Envelope;
    expect(missing.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "year", status: "unavailable" }),
      ]),
    );
    expect(
      missing.figures.filter((f) => f.key === "netWorthHistory.cash"),
    ).toEqual([]);
  });
});
