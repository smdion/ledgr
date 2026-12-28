/**
 * Compare Years' Pay card: each person's salary and bonus are Historical's, and take-home is what
 * the year's close recorded. A year that recorded none, or is in progress, has no figure.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import {
  notedAtClose,
  payEstimateSays,
  TAKE_HOME_NO_CHANGE,
  TAKE_HOME_SAYS,
  takeHomeGapSays,
  takeHomeNowSays,
  takeHomeTaxYearSays,
  takeHomeUnreadableSays,
} from "@/lib/config/display-labels/year-compare-pay";
import * as schema from "@/lib/db/schema-sqlite";
import type { YearCloseRecord } from "@/lib/db/shapes/year-close-record";
import type { Envelope } from "@/server/readings/envelope";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { readingTool } from "@/server/tools/reading-tools";
import { seedPerson, viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  coupleWithRecords,
  LAST_YEAR,
  UNRECORDED_YEAR as YEAR_BEFORE,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

type Db = Parameters<typeof coupleWithRecords>[0];
type TakeHome = Extract<YearCloseRecord["takeHome"], { status: "recorded" }>;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
  clearSharedBuilds();
});

async function household(seed: (db: Db) => void = () => {}) {
  const { caller, db, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  await coupleWithRecords(db);
  seed(db);
  return caller;
}

const NOT_RECORDED = { status: "notRecorded", reason: "failed" } as const;

function closed(db: Db, year: number, takeHome: Partial<TakeHome> = {}) {
  db.insert(schema.yearCloseRecords)
    .values({
      year,
      recordedOn: `${year}-12-31`,
      record: {
        profiles: null,
        verdict: NOT_RECORDED,
        targetMix: NOT_RECORDED,
        matchTerms: NOT_RECORDED,
        takeHome: {
          status: "recorded",
          pricedFor: `${year}-12-31`,
          estimate: true,
          taxes: "federal",
          taxYear: year,
          gross: 190_000,
          regular: 130_000,
          bonus: 5_000,
          people: [],
          leftOut: [],
          notes: [],
          ...takeHome,
        },
      },
    })
    .run();
}

const people = (db: Db) => db.select().from(schema.people).all();

function paid(
  db: Db,
  name: string,
  year: number,
  [salary, bonus]: [string, string],
) {
  const personId = people(db).find((p) => p.name === name)!.id;
  db.insert(schema.historicalSalaries)
    .values({ personId, year, salary, bonus })
    .run();
}

describe("Compare Years' Pay card", () => {
  it("shows the take-home each close recorded, and sends it to the chat", async () => {
    const caller = await household((db) => {
      closed(db, YEAR_BEFORE);
      closed(db, LAST_YEAR, { regular: 140_000, bonus: 8_500 });
    });
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, notes, about } = reading.sections!.pay;
    expect(rows).toEqual([
      expect.objectContaining({
        name: "takeHome",
        earlier: 135_000,
        later: 148_500,
        change: 13_500,
        changePercent: 0.1,
      }),
    ]);
    expect(notes).toEqual([]);
    expect(about).toEqual([TAKE_HOME_SAYS]);
    const tool = readingTool("yearCompare");
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(
      envelope.figures
        .filter((f) => f.key === "yearCompare.takeHome")
        .map((f) => [f.row, f.value]),
    ).toEqual([
      [String(YEAR_BEFORE), 135_000],
      [String(LAST_YEAR), 148_500],
    ]);
  });

  it("shows no take-home for a closed year that recorded none", async () => {
    const caller = await household((db) => closed(db, LAST_YEAR));
    const { sections } = await caller.projection.readings.getYearCompare();
    expect(sections!.pay.rows[0]).toMatchObject({
      earlier: null,
      later: 135_000,
      change: null,
      changePercent: null,
      noFigure: { earlier: false, later: false },
    });
    expect(sections!.pay).not.toHaveProperty("see");
  });

  it("names whose pay an estimate leaves out, and compares nothing with it", async () => {
    const caller = await household((db) => {
      closed(db, YEAR_BEFORE, {
        taxYear: 2025,
        leftOut: [{ person: "Sam", why: ["payNotSetUp"] }],
        notes: ["An account isn't counted."],
      });
      closed(db, LAST_YEAR);
    });
    const { sections } = await caller.projection.readings.getYearCompare();
    const { rows, notes, about } = sections!.pay;
    expect(rows[0]).toMatchObject({
      earlier: 135_000,
      later: 135_000,
      change: null,
      changePercent: null,
    });
    expect(notes).toEqual([takeHomeGapSays(YEAR_BEFORE, "Sam", "payNotSetUp")]);
    expect(about).toEqual([
      TAKE_HOME_SAYS,
      TAKE_HOME_NO_CHANGE,
      takeHomeTaxYearSays(YEAR_BEFORE, 2025),
      notedAtClose(YEAR_BEFORE, "An account isn't counted."),
    ]);
  });

  it("says so when the recorded take-home can't be read", async () => {
    const caller = await household((db) => {
      closed(db, LAST_YEAR, { regular: JSON.parse('"a lot"') });
    });
    const { sections } = await caller.projection.readings.getYearCompare();
    expect(sections!.pay.rows[0]!.later).toBeNull();
    expect(sections!.pay.notes).toEqual([takeHomeUnreadableSays(LAST_YEAR)]);
  });

  it("has Historical's pay for the year in progress, and names the page with its take-home", async () => {
    const caller = await household((db) => {
      closed(db, LAST_YEAR);
      paid(db, "Alex", LAST_YEAR, ["110000", "4000"]);
    });
    const { history } = await caller.historical.computeSummary();
    const { year, salaryDetails } = history.find((h) => h.isCurrent)!;
    const reading = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    const { rows, groups, about, see } = reading.sections!.pay;
    expect(rows[0]).toMatchObject({
      earlier: 135_000,
      later: null,
      change: null,
      noFigure: { earlier: false, later: true },
    });
    expect(see).toEqual({
      says: takeHomeNowSays(year),
      page: "Dashboard",
      href: "/",
    });
    const envelope = await shapedBy(readingTool("yearCompare"), reading);
    expect(JSON.stringify(envelope)).toContain(takeHomeNowSays(year));
    const own = groups!.map((g) => [
      g.title,
      ...g.rows.map((r) => [r.label, r.earlier, r.later]),
    ]);
    expect(own).toEqual([
      [
        "Alex",
        ["Salary", 110_000, salaryDetails["Alex"]!.base],
        ["Bonus", 4_000, salaryDetails["Alex"]!.bonus],
      ],
      // Sam had no pay recorded for the year before: missing, with no change.
      ["Sam", ["Salary", null, salaryDetails["Sam"]!.base]],
    ]);
    expect(groups![1]!.rows[0]!.change).toBeNull();
    expect(about).toContain(payEstimateSays(year));
  });

  it("reads this year's typed pay, and leaves out someone with no job or pay", async () => {
    const year = LAST_YEAR + 1;
    const caller = await household((db) => {
      paid(db, "Alex", year, ["121000", "0"]);
      paid(db, "Sam", year, ["82000", "0"]);
      void seedPerson(db, "Robin");
    });
    const { sections } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    const { groups, about } = sections!.pay;
    expect(groups!.map((g) => [g.title, g.rows[0]!.later])).toEqual([
      ["Alex", 121_000],
      ["Sam", 82_000],
    ]);
    expect(about).not.toContain(payEstimateSays(year));
  });

  it("keeps this year's pay after an early close, with the take-home it recorded", async () => {
    const year = LAST_YEAR + 1;
    const caller = await household((db) => {
      const [last] = db.select().from(schema.netWorthAnnual).all().slice(-1);
      const { id: _id, ...row } = last!;
      db.insert(schema.netWorthAnnual)
        .values({ ...row, yearEndDate: `${year}-12-31` })
        .run();
      closed(db, year);
    });
    const { sections, pair } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    expect(pair!.later).toEqual({ year, state: "closed" });
    expect(sections!.pay.rows[0]!.later).toBe(135_000);
    expect(sections!.pay.groups!.map((g) => g.rows[0]!.later)).toEqual([
      120_000, 80_000,
    ]);
  });

  it("lists no one when no job's pay is set up, with no $0 for it", async () => {
    const caller = await household((db) => {
      db.update(schema.salaryProfiles).set({ salaries: {} }).run();
    });
    const year = LAST_YEAR + 1;
    const { sections } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    expect(sections!.pay.groups).toEqual([]);
    expect(sections!.pay.about).toEqual([TAKE_HOME_SAYS]);
  });
});
