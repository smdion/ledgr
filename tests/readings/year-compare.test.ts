/**
 * The year comparison reading: each year's net worth is Historical's own row for it, and the
 * chat's tool carries both years and the change. A year with no record is missing, never $0.
 */
import "../routers/setup-mocks";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { YEAR_COMPARE_WORDS } from "@/lib/config/display-labels/year-compare";
import {
  incomeEstimateSays,
  MORTGAGE_FROM_SCHEDULE,
  mortgageSourceSays,
  NO_INVESTMENT_YEARS,
  noFlowsSays,
  notClosedSays,
  returnSays,
  savingsRateSays,
  YEAR_COMPARE_ROWS,
} from "@/lib/config/display-labels/year-compare-rows";
import {
  MORE_MILESTONES,
  noVerdictSays,
  targetIsTodaysSays,
  targetsDifferSays,
  verdictNowSays,
} from "@/lib/config/display-labels/year-compare-outlook";
import * as schema from "@/lib/db/schema-sqlite";
import { calendarDateOf } from "@/lib/utils/calendar-date";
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
} from "../fixtures/reading-households";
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

  it("shows the investments as Performance does, for all accounts and each one", async () => {
    const [before, year] = [YEAR_BEFORE, LAST_YEAR];
    const caller = await household(async (db) => {
      await coupleWithRecords(db);
      const accounts = db.select().from(schema.performanceAccounts).all();
      const row = {
        institution: "Example Funds",
        accountLabel: "Example",
        parentCategory: "Retirement",
        totalContributions: "1000",
        yearlyGainLoss: "400",
      };
      db.insert(schema.accountPerformance)
        .values([
          {
            ...row,
            year: before,
            performanceAccountId: accounts[0]!.id,
            beginningBalance: "9500",
            endingBalance: "10900",
          },
          {
            ...row,
            year,
            performanceAccountId: accounts[0]!.id,
            beginningBalance: "10900",
            fees: "25",
            endingBalance: "12275",
          },
          // Opened in the later year; its withdrawals leave its capital below zero.
          {
            ...row,
            year,
            performanceAccountId: accounts[1]!.id,
            beginningBalance: "0",
            distributions: "1200",
            endingBalance: "200",
          },
        ])
        .run();
    });
    const page = await caller.performance.computeSummary();
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, groups, about } = reading.sections!.investments;
    const figures = (list: { name: string; later: number | null }[]) =>
      Object.fromEntries(list.map((r) => [r.name, r.later]));
    const all = page.annualRows.find(
      (r) => r.year === year && r.category === PERF_CATEGORY_ALL,
    )!;
    expect(figures(rows)).toEqual({
      start: all.beginningBalance,
      moneyIn: all.totalContributions,
      growth: all.yearlyGainLoss,
      takenOut: all.distributions,
      accountFees: all.fees,
      end: all.endingBalance,
      yearReturn: all.annualReturnPct,
    });
    const own = page.accountRows.filter((r) => r.year === year);
    expect(
      groups!.map((g) => [g.title, figures(g.rows)["yearReturn"]]),
    ).toEqual(own.map((r) => [r.accountLabel, r.annualReturnPct]));
    const opened = own.find((r) => r.distributions > 0)!;
    expect(about).toContain(
      returnSays(year, opened.accountLabel, "belowZeroCapital"),
    );

    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(valuesOf(envelope, "yearReturn").at(-1)).toEqual([
      String(year),
      all.annualReturnPct,
    ]);
    expect(envelope.figures.filter((f) => f.of)).toEqual([]);
  });

  it("shows the taxes as Historical has them, and each year's balances by tax type", async () => {
    const caller = await household(async (db) => {
      await coupleWithRecords(db);
      db.update(schema.netWorthAnnual)
        .set({
          effectiveTaxRate: "0.15",
          portfolioByTaxLocation: {
            retirement: { preTax: 200_000, taxFree: 60_000 },
            portfolio: { afterTax: 40_000 },
          },
        })
        .where(eq(schema.netWorthAnnual.yearEndDate, `${LAST_YEAR}-12-31`))
        .run();
      // The stored split shows only for a year with no snapshot of its own.
      db.update(schema.portfolioSnapshots)
        .set({ snapshotDate: `${LAST_YEAR + 1}-01-15` })
        .run();
    });
    const { history } = await caller.historical.computeSummary();
    const row = history.find((h) => h.year === LAST_YEAR)!;
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, about } = reading.sections!.taxes;
    expect(Object.fromEntries(rows.map((r) => [r.name, r.later]))).toEqual({
      grossIncome: row.grossIncome,
      agi: row.combinedAgi,
      taxesPaid: row.taxesPaid,
      effectiveRate: 0.15,
      preTax: 200_000,
      taxFree: 60_000,
      afterTax: 40_000,
    });
    // The year before has no split and no taxes typed.
    expect(rows.filter((r) => r.earlier === null).map((r) => r.name)).toEqual([
      "taxesPaid",
      "effectiveRate",
      "preTax",
      "taxFree",
      "afterTax",
    ]);
    expect(about).toEqual([]);
    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(valuesOf(envelope, "taxFree")).toEqual([
      [String(LAST_YEAR), 60_000],
    ]);
  });

  it("calls this year's income an estimate, and its AGI not entered", async () => {
    const caller = await household(coupleWithRecords);
    const { history } = await caller.historical.computeSummary();
    const live = history.find((h) => h.isCurrent)!;
    const { sections } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: live.year,
    });
    const later = Object.fromEntries(
      sections!.taxes.rows.map((r) => [r.name, r.later]),
    );
    expect(later).toMatchObject({ grossIncome: live.grossIncome, agi: null });
    expect(sections!.taxes.about).toEqual([incomeEstimateSays(live.year)]);
  });

  it("divides each year's contributions by its gross pay, this year's by its pay so far", async () => {
    const caller = await household(async (db) => {
      await coupleWithRecords(db);
      const [account] = db.select().from(schema.performanceAccounts).all();
      db.insert(schema.accountPerformance)
        .values(
          [
            { year: YEAR_BEFORE, totalContributions: "19000" },
            { year: LAST_YEAR, totalContributions: "28500" },
            { year: LAST_YEAR + 1, totalContributions: "9000" },
          ].map((year) => ({
            // Typed today, so none of this year's money is the plan's.
            figuresThrough: calendarDateOf(new Date()),
            ...year,
            performanceAccountId: account!.id,
            institution: "Example Funds",
            accountLabel: "Example",
            parentCategory: "Retirement",
            beginningBalance: "10000",
            employerContributions: "2000",
            yearlyGainLoss: "0",
            endingBalance: "40000",
          })),
        )
        .run();
    });
    // Each closed year's gross pay is $190,000, and the contributions hold the employer's.
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, about } = reading.sections!.savingsRate;
    expect(rows).toEqual([
      expect.objectContaining({ unit: "rate", earlier: 0.1, later: 0.15 }),
    ]);
    expect(rows[0]!.change).toBeCloseTo(0.05, 12);
    expect(about).toEqual(savingsRateSays(undefined));
    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(valuesOf(envelope, "savingsRate")).toEqual([
      [String(YEAR_BEFORE), 0.1],
      [String(LAST_YEAR), 0.15],
    ]);

    const { history } = await caller.historical.computeSummary();
    const { paySoFar, year } = history.find((h) => h.isCurrent)!;
    const soFar = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    expect(soFar.sections!.savingsRate).toMatchObject({
      rows: [{ earlier: 0.15, later: 9000 / paySoFar! }],
      about: savingsRateSays(year),
    });
  });

  it("has no savings rate for a year with no contribution total, never 0%", async () => {
    const caller = await household(coupleWithRecords);
    const { sections } = await caller.projection.readings.getYearCompare();
    expect(sections!.savingsRate.rows).toEqual([
      expect.objectContaining({ earlier: null, later: null, change: null }),
    ]);
  });

  it("shows each year's own FI target, its milestones and the verdict its close recorded", async () => {
    const caller = await household(async (db) => {
      await coupleWithRecords(db);
      for (const [year, fiTarget, fiSpending] of [
        [YEAR_BEFORE, "1000000.00", "todays_budget"],
        [LAST_YEAR, "1280000.00", "retirement_budget"],
      ] as const)
        db.update(schema.netWorthAnnual)
          .set({ fiTarget, fiSpending })
          .where(eq(schema.netWorthAnnual.yearEndDate, `${year}-12-31`))
          .run();
      db.insert(schema.yearCloseRecords)
        .values({
          year: LAST_YEAR,
          recordedOn: `${LAST_YEAR}-12-30`,
          record: {
            profiles: null,
            verdict: {
              status: "recorded",
              kind: "onTrack",
              leads: "simulated",
              notes: [],
              projection: {
                firstYear: LAST_YEAR,
                endYear: 2070,
                holds: true,
                failure: null,
              },
              simulation: {
                successRate: 0.934,
                bar: 0.9,
                ranAt: null,
                preset: null,
                failure: null,
              },
            },
            targetMix: { status: "notRecorded", reason: "failed" },
            matchTerms: { status: "notRecorded", reason: "failed" },
            takeHome: { status: "notRecorded", reason: "failed" },
          },
        })
        .run();
      db.insert(schema.appSettings)
        .values({
          key: "milestone_first_reached",
          value: {
            since: `${LAST_YEAR}-01-01`,
            reached: { lowCost: `${LAST_YEAR}-03-01`, zero: "" },
          },
        })
        .run();
    });
    const { years: history } = await caller.netWorth.computeDetailedHistory();
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, about } = reading.sections!.outlook;
    const progressIn = (year: number) =>
      history.find((h) => h.year === year)!.fiProgress;
    expect(rows).toMatchObject([
      { name: "fiTarget", earlier: 1_000_000, later: 1_280_000 },
      {
        name: "fiProgress",
        earlier: progressIn(YEAR_BEFORE),
        later: progressIn(LAST_YEAR),
      },
    ]);
    // $300,000 invested and $20,000 cash.
    expect(rows[1]!.later).toBe(0.25);
    expect(about).toEqual([
      targetsDifferSays(
        { year: YEAR_BEFORE, covers: "todays_budget" },
        { year: LAST_YEAR, covers: "retirement_budget" },
      ),
      `Milestones first reached in ${LAST_YEAR}: Low cost.`,
      MORE_MILESTONES,
      noVerdictSays([YEAR_BEFORE]),
      `When ${LAST_YEAR} was closed on Dec 30, ${LAST_YEAR}, the plan was on track. The Simulation's success rate was 93%, and on track needs 90%.`,
    ]);
    const envelope = (await shapedBy(compare, reading)) as Envelope;
    expect(valuesOf(envelope, "fiTarget")).toEqual([
      [String(YEAR_BEFORE), 1_000_000],
      [String(LAST_YEAR), 1_280_000],
    ]);
  });

  it("never shows today's FI target for a closed year that recorded none", async () => {
    const caller = await household(coupleWithRecords);
    const { history } = await caller.historical.computeSummary();
    const { year } = history.find((h) => h.isCurrent)!;
    const { sections } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    const [target] = sections!.outlook.rows;
    expect(target).toMatchObject({ earlier: null, change: null });
    expect(target!.later).toBeGreaterThan(0);
    expect(sections!.outlook.about).toEqual([
      noVerdictSays([LAST_YEAR]),
      verdictNowSays(year),
    ]);
  });

  it("says this year's FI target is still today's when it is closed in December", async () => {
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date(LAST_YEAR, 11, 30, 12),
    });
    const caller = await household(coupleWithRecords);
    const { pair, sections } =
      await caller.projection.readings.getYearCompare();
    expect(pair!.later).toEqual({ year: LAST_YEAR, state: "closed" });
    expect(sections!.outlook.rows[0]!.later).toBeGreaterThan(0);
    expect(sections!.outlook.about).toContain(targetIsTodaysSays(LAST_YEAR));
  });

  it("looks ahead to next year's IRS limits, estimated from this year's until it has its own", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 5, 15, 12) });
    const limits = (
      taxYear: number,
      origin: "seed" | "carried",
      ira: string,
    ) => [
      { taxYear, origin, limitType: "ira_limit", value: ira },
      { taxYear, origin, limitType: "hsa_catchup_limit", value: "1000" },
    ];
    let testDb: Parameters<typeof coupleWithRecords>[0];
    const caller = await household(async (db) => {
      testDb = db;
      await coupleWithRecords(db);
      db.delete(schema.contributionLimits).run();
      db.insert(schema.contributionLimits)
        .values(limits(2027, "seed", "7500"))
        .run();
      db.insert(schema.appSettings)
        .values({ key: "irs_limit_growth_rate", value: 0.02 })
        .run();
    });
    const { ahead } = await caller.projection.readings.getYearCompare();
    expect(ahead!.columns).toEqual({ earlier: "2027", later: "2028" });
    expect(ahead!.rows).toMatchObject([
      { label: "IRA: Annual limit", earlier: 7_500, later: 7_650 },
      // Fixed by law: it doesn't grow.
      { name: "hsa_catchup_limit", earlier: 1_000, later: 1_000 },
    ]);
    expect(ahead!.about[0]).toBe(
      "2028's IRS limits are estimated. Ledgr has none for 2028 yet, so these are 2027's, grown 2.0% a year. An amount fixed by law doesn't grow.",
    );

    testDb!
      .insert(schema.contributionLimits)
      .values(limits(2028, "carried", "7500"))
      .run();
    clearSharedBuilds();
    const copied = await caller.projection.readings.getYearCompare();
    expect(copied.ahead!.rows[0]).toMatchObject({ later: 7_500, change: 0 });
    expect(copied.ahead!.about[0]).toContain("copied from an earlier year");

    testDb!.delete(schema.contributionLimits).run();
    clearSharedBuilds();
    const none = await caller.projection.readings.getYearCompare();
    expect(none.ahead).toBeNull();
    expect(none.sections!.netWorth.rows[0]!.later).not.toBeNull();
  });

  it("says so when Performance has no records, with no figure made up", async () => {
    const caller = await household(coupleWithRecords);
    const reading = await caller.projection.readings.getYearCompare();
    expect(reading.sections!.investments).toMatchObject({
      groups: [],
      about: [NO_INVESTMENT_YEARS],
    });
    for (const row of reading.sections!.investments.rows)
      expect([row.earlier, row.later, row.change]).toEqual([null, null, null]);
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
