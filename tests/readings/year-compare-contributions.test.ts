/**
 * Compare Years' Contributions card: the money added is Performance's own, split into the
 * household's and the employer's, and a past year's IRS room uses that year's stored limits.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import {
  contributionLimitTitle,
  CONTRIBUTIONS_SAY,
  estimatedSays,
  LIMITS_SAY,
  NO_SPLIT_SAYS,
  ROOM_ISSUES,
  roomStillOpen,
} from "@/lib/config/display-labels/year-compare-contributions";
import * as schema from "@/lib/db/schema-sqlite";
import { comparableLimits } from "@/lib/pure/contributions/year-compare-contributions";
import type { Envelope } from "@/server/readings/envelope";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { readingTool } from "@/server/tools/reading-tools";
import { viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  coupleWithRecords,
  LAST_YEAR,
  UNRECORDED_YEAR as YEAR_BEFORE,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

type Db = Parameters<typeof coupleWithRecords>[0];
type Insert = typeof schema.accountPerformance.$inferInsert;
type Row = Pick<Insert, "year" | "totalContributions"> & Partial<Insert>;
const titleFor = (person: string) =>
  contributionLimitTitle(person, comparableLimits()[0]!.label);
const TITLE = titleFor("Alex");

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
  clearSharedBuilds();
});

/** The couple, with Alex's 401(k) holding `rows` and `limit` stored for each year in `limits`. */
async function household(rows: Row[], limits: Record<number, number> = {}) {
  const { caller, db, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  await coupleWithRecords(db);
  addRows(db, rows);
  db.delete(schema.contributionLimits).run();
  for (const [taxYear, value] of Object.entries(limits))
    db.insert(schema.contributionLimits)
      .values({
        taxYear: Number(taxYear),
        limitType: "401k_employee_limit",
        value: String(value),
      })
      .run();
  return caller;
}

function addRows(db: Db, rows: Row[]) {
  if (rows.length === 0) return;
  const [account] = db.select().from(schema.performanceAccounts).all();
  const alex = db
    .select()
    .from(schema.people)
    .all()
    .find((p) => p.name === "Alex")!;
  db.insert(schema.accountPerformance)
    .values(
      rows.map((row) => ({
        performanceAccountId: account!.id,
        ownerPersonId: alex.id,
        institution: "Example Funds",
        accountLabel: "Example",
        parentCategory: "Retirement",
        beginningBalance: "10000",
        yearlyGainLoss: "0",
        endingBalance: "40000",
        ...row,
      })),
    )
    .run();
}

const BEFORE: Row = {
  year: YEAR_BEFORE,
  totalContributions: "15000",
  employerContributions: "3000",
};
const LAST: Row = {
  year: LAST_YEAR,
  totalContributions: "21000",
  employerContributions: "4000",
};

describe("Compare Years' Contributions card", () => {
  it("splits Performance's money in, for all accounts and each matched one", async () => {
    const caller = await household([BEFORE, LAST], { [LAST_YEAR]: 23_500 });
    const page = await caller.performance.computeSummary();
    const all = page.annualRows.find(
      (r) => r.year === LAST_YEAR && r.category === PERF_CATEGORY_ALL,
    )!;
    const reading = await caller.projection.readings.getYearCompare();
    const { rows, groups, about } = reading.sections!.contributions;
    expect(rows).toMatchObject([
      { name: "ownMoney", earlier: 12_000, later: 17_000 },
      { name: "employerMoney", earlier: 3_000, later: 4_000 },
    ]);
    expect(rows[0]!.later! + rows[1]!.later!).toBe(all.totalContributions);
    expect(rows[1]!.later).toBe(all.employerContributions);
    // The year before has no stored limit: nothing is worked out for it.
    expect(groups!.map((g) => [g.title, g.rows])).toMatchObject([
      [
        page.accountRows[0]!.accountLabel,
        [
          { earlier: 12_000, later: 17_000 },
          { earlier: 3_000, later: 4_000 },
        ],
      ],
      [
        TITLE,
        [
          { name: "irsLimit", earlier: null, later: 23_500, change: null },
          { name: "roomLeft", earlier: null, later: 6_500, change: null },
        ],
      ],
    ]);
    expect(about).toEqual([CONTRIBUTIONS_SAY, LIMITS_SAY]);

    const tool = readingTool("yearCompare");
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    const sent = (name: string) =>
      envelope.figures
        .filter((f) => f.key === `yearCompare.${name}`)
        .map((f) => f.value);
    expect(sent("ownMoney")).toEqual([12_000, 17_000]);
    expect(sent("employerMoney")).toEqual([3_000, 4_000]);
  });

  it("shows this year's limit, and leaves its room to the Contributions page", async () => {
    const year = LAST_YEAR + 1;
    const caller = await household([LAST, { ...LAST, year }], {
      [LAST_YEAR]: 23_500,
      [year]: 24_500,
    });
    const { sections } = await caller.projection.readings.getYearCompare({
      yearA: LAST_YEAR,
      yearB: year,
    });
    const { groups, see } = sections!.contributions;
    expect(groups!.at(-1)).toMatchObject({
      title: TITLE,
      rows: [
        { earlier: 23_500, later: 24_500 },
        {
          earlier: 6_500,
          later: null,
          change: null,
          noFigure: { earlier: false, later: true },
        },
      ],
    });
    expect(see).toEqual({
      says: roomStillOpen(year),
      page: "Contributions page",
      href: "/contributions",
    });
  });

  it("names the reason a room isn't known, and amounts marked as estimates", async () => {
    const caller = await household(
      [
        { ...LAST, year: YEAR_BEFORE, ownerPersonId: null },
        {
          ...LAST,
          totalContributions: "25000",
          employerContributions: "0",
          estimatedFields: ["employeeContrib"],
        },
      ],
      { [YEAR_BEFORE]: 23_000, [LAST_YEAR]: 23_500 },
    );
    const { sections } = await caller.projection.readings.getYearCompare();
    const { about, groups } = sections!.contributions;
    expect(groups!.find((g) => g.title === TITLE)!.rows).toMatchObject([
      { earlier: 23_000, later: 23_500 },
      { earlier: null, later: 0, noFigure: { earlier: false, later: false } },
    ]);
    expect(about).toEqual([
      CONTRIBUTIONS_SAY,
      NO_SPLIT_SAYS,
      estimatedSays(String(LAST_YEAR)),
      LIMITS_SAY,
      ROOM_ISSUES.noOwner(TITLE, YEAR_BEFORE),
      ROOM_ISSUES.over(TITLE, LAST_YEAR),
      // The account could be Sam's too.
      ROOM_ISSUES.noOwner(titleFor("Sam"), YEAR_BEFORE),
    ]);
  });

  it("never names the employer's row when it isn't shown", async () => {
    const caller = await household([
      { ...BEFORE, employerContributions: "0" },
      { ...LAST, employerContributions: "0" },
    ]);
    const { sections } = await caller.projection.readings.getYearCompare();
    const { rows, about } = sections!.contributions;
    expect(rows).toMatchObject([
      { name: "ownMoney", earlier: 15_000, later: 21_000 },
    ]);
    expect(about).toEqual([]);
  });

  it("has no figure, and no line about one, with no Performance records", async () => {
    const caller = await household([]);
    const { sections } = await caller.projection.readings.getYearCompare();
    expect(sections!.contributions).toMatchObject({
      rows: [{ name: "ownMoney", earlier: null, later: null, change: null }],
      groups: [],
      about: [],
    });
  });
});
