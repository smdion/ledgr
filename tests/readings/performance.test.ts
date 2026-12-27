/**
 * The performance reading is the Performance page's own summary: each year's row of one category
 * and the lifetime totals of the summary cards. The tool sends each year's return as the table
 * writes it, says when a year is in progress or its return is missing or unreliable, and names
 * no records as missing, never $0.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_DEFAULT,
  PERF_CATEGORY_HSA,
  PERF_CATEGORY_RETIREMENT,
  UNCOUNTED_ROW_HELP,
} from "@/lib/config/display-labels";
import {
  balanceMismatchSays,
  RETURN_CAPITAL_NOTES,
  retirementUnsplitSays,
  returnTimingSays,
} from "@/lib/config/display-labels/performance-tips";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import type { performanceReading } from "@/server/services/readings/performance";
import { createTestCaller } from "../routers/setup-app";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const performance = readingTool("performance");
type Reading = Awaited<ReturnType<typeof performanceReading>>;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

type Row = typeof schema.annualPerformance.$inferInsert;
const row = (over: Partial<Row> & Pick<Row, "year" | "category">): Row => ({
  beginningBalance: "100000",
  totalContributions: "20000",
  yearlyGainLoss: "11000",
  endingBalance: "131000",
  employerContributions: "4000",
  distributions: "0",
  fees: "100",
  rollovers: "0",
  lifetimeGains: "41000",
  lifetimeContributions: "90000",
  lifetimeMatch: "14000",
  isCurrentYear: false,
  isFinalized: true,
  ...over,
});

async function household() {
  const opened = await createTestCaller();
  cleanups.push(opened.cleanup);
  opened.db
    .insert(schema.annualPerformance)
    .values([
      row({ year: 2024, category: PERF_CATEGORY_ALL }),
      row({
        year: 2025,
        category: PERF_CATEGORY_ALL,
        beginningBalance: "131000",
        yearlyGainLoss: "-6500",
        endingBalance: "144400",
        lifetimeGains: "34500",
        lifetimeContributions: "110000",
        isCurrentYear: true,
        isFinalized: false,
      }),
      row({ year: 2025, category: PERF_CATEGORY_DEFAULT, isCurrentYear: true }),
    ])
    .run();
  return opened.caller;
}

const envelopeOf = async (reading: unknown, input: unknown = {}) =>
  (await shapedBy(performance, reading, input)) as Envelope;

const of = (envelope: Envelope, key: string) =>
  envelope.figures.filter((f) => f.key === `performance.${key}`);

describe("investment_performance meets the reading contract", () => {
  it("serves the page's rows and lifetime totals, each year's return as the table writes it", async () => {
    const caller = await household();
    const page = await caller.performance.computeSummary();
    const reading = await caller.projection.readings.getPerformance();
    expect(reading.lifetimeTotals).toEqual(page.lifetimeTotals);
    const pageRows = page.annualRows.filter(
      (r) => r.category === PERF_CATEGORY_ALL,
    );
    expect(reading.years.map((y) => [y.year, y.annualReturnPct])).toEqual(
      [...pageRows]
        .sort((a, b) => b.year - a.year)
        .map((r) => [r.year, r.annualReturnPct]),
    );

    const envelope = await envelopeOf(reading);
    expect(envelope.topic).toBe("performance");
    expect(envelope.answers.map((a) => a.leads)).toEqual([true, false, false]);
    expect(of(envelope, "lifetimeGains")[0]?.value).toBe(
      page.lifetimeTotals?.gains,
    );
    const returns = of(envelope, "annualReturnPct");
    expect(returns.map((f) => f.row)).toEqual(["2025", "2024"]);
    expect(returns[1]?.display).toMatch(/^-?\d+\.\d%$/);
    // The current year is in progress. The finalized one has no dates: $11,000 on $100,000 + half
    // of $20,000 is 10.0%, and on $100,000 (all of it in on the last day) 11.0%.
    expect(envelope.answers[1]?.verdict).toMatch(/In progress/);
    expect(envelope.answers[2]?.verdict).toBe(
      "Timing not known. Ledgr has this year's totals but not the dates, so the 10.0% assumes money moved evenly. If it had all moved on January 1, the return would be 9.2%. If on December 31, 11.0%.",
    );
    expect(unexplainedFigures(envelope)).toEqual([]);
  });

  it("reads one category's rows when asked, with the lifetime totals still all accounts'", async () => {
    const caller = await household();
    const reading = await caller.projection.readings.getPerformance({
      category: PERF_CATEGORY_DEFAULT,
    });
    expect(reading.years.map((y) => y.year)).toEqual([2025]);
    const envelope = await envelopeOf(reading, {
      category: PERF_CATEGORY_DEFAULT,
    });
    expect(envelope.scope).toContain(PERF_CATEGORY_DEFAULT);
    expect(of(envelope, "year").map((f) => f.shownOn.card)).toEqual([
      "Annual Performance",
    ]);
    // No snapshot here: the card shows the latest row's Ending.
    expect(of(envelope, "portfolioValueFromRecords")[0]?.shownOn.card).toBe(
      "Lifetime Contributions",
    );
  });
});

const year = (over: Partial<Reading["years"][number]>) => ({
  year: 2025,
  beginningBalance: 0,
  totalContributions: 0,
  employerContributions: 0,
  distributions: 0,
  fees: 0,
  rollovers: 0,
  yearlyGainLoss: 0,
  endingBalance: 0,
  annualReturnPct: null,
  returnState: "measured" as const,
  timing: null,
  isFinalized: true,
  uncountedByAccounts: false,
  ...over,
});

const reading = (
  years: Reading["years"],
  over: Partial<Reading> = {},
): Reading => ({
  category: PERF_CATEGORY_ALL,
  retirementUnsplitYears: [],
  balanceMismatch: null,
  categories: years.length > 0 ? [PERF_CATEGORY_ALL] : [],
  lastSnapshotDate: null,
  lifetimeTotals: null,
  years,
  notes: [],
  ...over,
});

const TOTALS = {
  gains: 41_000,
  contributions: 90_000,
  match: 14_000,
  fees: 300,
  distributions: 0,
  endingBalance: 131_000,
};

describe("investment_performance's years without a return", () => {
  it("sends no return for a year with no invested money, and says why", async () => {
    const envelope = await envelopeOf(
      reading([year({ returnState: "zeroCapital" })]),
    );
    expect(of(envelope, "annualReturnPct")).toEqual([]);
    expect(envelope.answers[0]?.leads).toBe(true);
    expect(envelope.answers[0]?.verdict).toMatch(/^No return/);
  });

  it("sends an unreliable return with its note", async () => {
    const envelope = await envelopeOf(
      reading([
        year({
          beginningBalance: 1000,
          distributions: 5000,
          yearlyGainLoss: 50,
          annualReturnPct: -0.033,
          returnState: "belowZeroCapital",
        }),
      ]),
    );
    expect(of(envelope, "annualReturnPct")[0]?.display).toBe("-3.3%");
    expect(envelope.answers[0]?.verdict).toBe(
      RETURN_CAPITAL_NOTES.belowZeroCapital,
    );
  });

  it("names no records as missing, never $0", async () => {
    const envelope = await envelopeOf(reading([]));
    expect(envelope.answers).toEqual([]);
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toMatchObject([
      { key: "performance", status: "notEntered" },
    ]);
  });

  it("says a category the records don't hold isn't held, with no snapshot advice", async () => {
    const envelope = await envelopeOf(
      reading([], {
        category: PERF_CATEGORY_HSA,
        categories: [PERF_CATEGORY_ALL],
      }),
      { category: PERF_CATEGORY_HSA },
    );
    expect(envelope.missing).toMatchObject([
      { key: "performance", status: "unavailable" },
    ]);
    expect(envelope.missing[0]?.says).not.toMatch(/snapshot/);
  });

  it("names the Retirement years the rollup can't split, as the tab's note does", async () => {
    const unsplit = [
      { year: 2023, reason: "noAccounts" as const },
      { year: 2024, reason: "accountsDiffer" as const },
    ];
    const envelope = await envelopeOf(
      reading([year({ year: 2025 })], {
        category: PERF_CATEGORY_RETIREMENT,
        retirementUnsplitYears: unsplit,
      }),
      { category: PERF_CATEGORY_RETIREMENT },
    );
    expect(envelope.missing).toMatchObject([
      {
        key: "retirementUnsplit",
        says: retirementUnsplitSays(unsplit),
      },
    ]);
  });

  it("never calls a Retirement rollup with every year unsplit not held", async () => {
    const envelope = await envelopeOf(
      reading([], {
        category: PERF_CATEGORY_RETIREMENT,
        categories: [PERF_CATEGORY_ALL, PERF_CATEGORY_DEFAULT],
        retirementUnsplitYears: [{ year: 2025, reason: "noAccounts" }],
      }),
      { category: PERF_CATEGORY_RETIREMENT },
    );
    expect(envelope.missing.map((m) => m.key)).toEqual(["retirementUnsplit"]);
  });

  it("flags a row no account counts, as the table's badge does", async () => {
    const envelope = await envelopeOf(
      reading([year({ uncountedByAccounts: true, isFinalized: false })]),
    );
    expect(envelope.answers[0]?.verdict).toContain(UNCOUNTED_ROW_HELP);
  });
});

describe("investment_performance's timing of money in and out", () => {
  // Late money: $100,000 start, $100,000 in on October 1, $10,000 gain.
  const late = {
    beginningBalance: 100_000,
    totalContributions: 100_000,
    yearlyGainLoss: 10_000,
    annualReturnPct: 10_000 / 150_000,
  };

  it("sends the return by date beside Return, with the page's words", async () => {
    const timing = {
      kind: "matters",
      byDate: 0.080044,
      through: null,
    } as const;
    const envelope = await envelopeOf(reading([year({ ...late, timing })]));
    expect(of(envelope, "annualReturnPct")[0]?.display).toBe("6.7%");
    expect(of(envelope, "returnByDate")[0]).toMatchObject({
      display: "8.0%",
      row: "2025",
    });
    expect(envelope.answers[0]?.verdict).toBe(
      `Timing matters. ${returnTimingSays(timing, late.annualReturnPct).tip}`,
    );
    expect(unexplainedFigures(envelope)).toEqual([]);
  });

  it("says the dates aren't known, with no figure for them", async () => {
    const timing = {
      kind: "unknown",
      firstDay: 0.050068,
      lastDay: 0.1,
      through: null,
    } as const;
    const envelope = await envelopeOf(reading([year({ ...late, timing })]));
    expect(of(envelope, "returnByDate")).toEqual([]);
    expect(envelope.answers[0]?.verdict).toMatch(
      /^Timing not known\. Ledgr has/,
    );
  });

  it("is the page's own line, in the reading too", async () => {
    const opened = await createTestCaller();
    cleanups.push(opened.cleanup);
    opened.db
      .insert(schema.annualPerformance)
      .values(
        row({
          year: 2024,
          category: PERF_CATEGORY_ALL,
          beginningBalance: "100000",
          totalContributions: "100000",
          yearlyGainLoss: "10000",
          endingBalance: "210000",
          fees: "0",
        }),
      )
      .run();
    const page = await opened.caller.performance.computeSummary();
    const served = await opened.caller.projection.readings.getPerformance();
    expect(served.years[0]?.timing?.kind).toBe("unknown");
    expect(served.years[0]?.timing).toEqual(page.annualRows[0]?.timing);
  });
});

describe("investment_performance's Portfolio Value", () => {
  it("is the snapshot's, recorded on its day, with the page's mismatch warning", async () => {
    const envelope = await envelopeOf(
      reading([year({})], {
        lifetimeTotals: TOTALS,
        lastSnapshotDate: "2025-06-30",
        balanceMismatch: {
          perfTotal: 129_000,
          snapTotal: 131_000,
          delta: -2_000,
        },
      }),
    );
    expect(of(envelope, "portfolioValue")[0]?.dollars).toEqual({
      recordedOn: "2025-06-30",
    });
    // The page's own warning, its amounts as the page writes them.
    expect(envelope.answers[0]?.verdict).toBe(
      `Balance mismatch: ${balanceMismatchSays("$129,000.00", "$131,000.00", "$2,000.00")}`,
    );
    expect(of(envelope, "mismatchSnapshotTotal")[0]?.value).toBe(131_000);
  });

  it("is the latest row's Ending, said as such, when no snapshot is recorded", async () => {
    const envelope = await envelopeOf(
      reading([year({})], { lifetimeTotals: TOTALS }),
    );
    expect(of(envelope, "portfolioValue")).toEqual([]);
    expect(of(envelope, "portfolioValueFromRecords")[0]?.means).toMatch(
      /No portfolio snapshot/,
    );
  });
});
