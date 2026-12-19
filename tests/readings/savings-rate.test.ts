/**
 * The savings rate reading equals what the pages compute today (householdSavings over the
 * contribution summary, with each page's people, view and switches), and the savings_rate
 * tool carries its lead, verdict and sentence, on a household above the high-income line where
 * the rate with the match and the one the page shows first disagree.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_TAX_FILING_STATUS,
  SK_HIGH_INCOME_THRESHOLD,
  SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
  SK_SAVINGS_RATE_MATCH,
  SK_SAVINGS_RATE_THRESHOLDS,
} from "@/lib/constants/settings-keys";
import { householdSavings } from "@/lib/pure/contributions/savings-rate";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { formatSavingsRate } from "@/lib/utils/format";
import type { Envelope } from "@/server/readings/envelope";
import { NOTE_LIMIT, untrustedAll } from "@/server/tools/privacy";
import { readingTool } from "@/server/tools/reading-tools";
import {
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { shapedBy } from "./contract";

/** The savings_rate tool's envelope for `reading`. */
const envelopeOfReading = async (reading: unknown) =>
  (await shapedBy(readingTool("savingsRate"), reading)) as Envelope;
const figureOf = (envelope: Envelope, id: string | undefined) =>
  envelope.figures.find((f) => f.id === id);

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** Alex ($150,000, a matched 401(k) and a brokerage), Sam (a $0-pay job with an IRA) and a
 *  joint brokerage, under the active Contribution Profile; `settings` saved. */
async function household(settings: Record<string, unknown> = {}) {
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const alex = await seedPerson(t.db, "Alex", "1985-03-01");
  const sam = await seedPerson(t.db, "Sam", "1987-08-01");
  const alexJob = seedJob(t.db, alex, { annualSalary: "150000" });
  const samJob = seedJob(t.db, sam, { annualSalary: "0" });
  const rows: [number, string, string][] = [
    [
      seedContributionAccount(t.db, {
        personId: alex,
        jobId: alexJob,
        employerMatchType: "percent_of_contribution",
        employerMatchRate: "0.5",
        employerMaxMatchPct: "0.06",
      }),
      "percent_of_salary",
      "10",
    ],
    [
      seedContributionAccount(t.db, {
        personId: alex,
        jobId: alexJob,
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
      }),
      "fixed_annual",
      "6000",
    ],
    [
      seedContributionAccount(t.db, {
        personId: sam,
        jobId: samJob,
        accountType: "ira",
        taxTreatment: "tax_free",
      }),
      "fixed_annual",
      "3000",
    ],
    [
      seedContributionAccount(t.db, {
        personId: null,
        ownership: "joint",
        accountType: "brokerage",
        parentCategory: "Portfolio",
        taxTreatment: "after_tax",
      }),
      "fixed_annual",
      "2400",
    ],
  ];
  const contributionProfileId = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: Object.fromEntries(
        rows.map(([id, contributionMethod, contributionValue]) => [
          String(id),
          { contributionMethod, contributionValue },
        ]),
      ),
    },
  });
  const saved = {
    [SK_ACTIVE_CONTRIB_PROFILE_ID]: contributionProfileId,
    // The household's return status (a W-4 never stands in for it).
    [SK_TAX_FILING_STATUS]: "MFJ",
    ...settings,
  };
  for (const [key, value] of Object.entries(saved))
    t.db
      .insert(schema.appSettings)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
      .run();
  const summary = await t.caller.contribution.computeSummary({});
  return { ...t, alex, sam, summary };
}

type Household = Awaited<ReturnType<typeof household>>;

/** householdSavings over the same summary, for `counts` (default: everyone with a current job). */
function jobSavings(
  { summary }: Household,
  viewMode: ViewMode,
  excludeMatch: boolean,
  includePortfolio = true,
  counts = (p: Household["summary"]["people"][number]) => p.result != null,
) {
  const counted = summary.people.filter(counts);
  return householdSavings(counted, summary.jointAccountTypes, viewMode, {
    excludeMatch,
    includePortfolio,
  });
}

describe("the savings rate reading", () => {
  it("is householdSavings over everyone with a current job, for every view and Portfolio choice", async () => {
    const h = await household();
    for (const viewMode of ["projected", "blended", "ytd"] as const)
      for (const includePortfolio of [true, false]) {
        const reading = await h.caller.projection.readings.getSavingsRate({
          viewMode,
          includePortfolio,
        });
        for (const [side, excludeMatch] of [
          ["withMatch", false],
          ["withoutMatch", true],
        ] as const) {
          expect(reading[side].all).toEqual(
            jobSavings(h, viewMode, excludeMatch),
          );
          expect(reading[side].counted).toEqual(
            jobSavings(h, viewMode, excludeMatch, includePortfolio),
          );
        }
      }
  });

  it("with no input, reads the saved switches over the projected year", async () => {
    const h = await household({
      [SK_SAVINGS_RATE_MATCH]: "exclude",
      [SK_SAVINGS_RATE_INCLUDE_PORTFOLIO]: false,
    });
    const reading = await h.caller.projection.readings.getSavingsRate();
    expect(reading).toMatchObject({
      viewMode: "projected",
      people: "withJob",
      leads: "withoutMatch",
      verdict: { kind: "matchLeftOut" },
      switches: {
        excludeMatch: true,
        includePortfolio: false,
      },
    });
    expect(reading.withoutMatch.counted).toEqual(
      jobSavings(h, "projected", true, false),
    );
  });

  it("counts Sam's job at a $0 salary: $3,000 more than counting pay above $0", async () => {
    const h = await household();
    const reading = await h.caller.projection.readings.getSavingsRate();
    const payAboveZero = jobSavings(
      h,
      "projected",
      false,
      true,
      (p) => p.salary !== null && p.salary > 0,
    );
    expect(reading.withMatch.all.total - payAboveZero.total).toBeCloseTo(
      3000,
      2,
    );
  });

  it("gives one person's rate without the joint accounts, alone and as the page's per-person line", async () => {
    const h = await household();
    const reading = await h.caller.projection.readings.getSavingsRate({
      people: { personId: h.alex },
    });
    const alex = h.summary.people.filter((p) => p.person.id === h.alex);
    const own = householdSavings(alex, [], "projected", {
      excludeMatch: false,
    });
    expect(reading.withMatch.all).toEqual(own);
    const whole = await h.caller.projection.readings.getSavingsRate();
    expect(whole.perPerson).toContainEqual({
      personId: h.alex,
      noPayYet: false,
      rate: own.rate,
    });
  });

  it("judges the shown rate against the household's Checkup bars", async () => {
    const h = await household({ [SK_SAVINGS_RATE_THRESHOLDS]: "[0.99, 0.01]" });
    const reading = await h.caller.projection.readings.getSavingsRate();
    expect(reading.verdict).toMatchObject({
      level: "yellow",
      bars: [0.99, 0.01],
    });
  });

  it("on auto, leaves the match out at or above the high-income line; the browser's switch wins", async () => {
    const h = await household({ [SK_HIGH_INCOME_THRESHOLD]: 100_000 });
    const auto = await h.caller.projection.readings.getSavingsRate();
    expect(auto).toMatchObject({
      leads: "withoutMatch",
      verdict: { kind: "matchLeftOutAboveLine" },
      switches: {
        excludeMatch: true,
        highIncome: true,
        highIncomeLine: 100_000,
      },
    });
    const included = await h.caller.projection.readings.getSavingsRate({
      match: "include",
    });
    expect(included).toMatchObject({
      leads: "withMatch",
      verdict: { kind: "matchCountedAboveLine" },
    });
  });
});

describe("savings_rate meets the reading contract", () => {
  it("carries the lead and both rates when the page leads without the match above the line", async () => {
    const h = await household({ [SK_HIGH_INCOME_THRESHOLD]: 100_000 });
    const reading = await h.caller.projection.readings.getSavingsRate();
    const envelope = await envelopeOfReading(reading);
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    const [lead, other] = envelope.answers;
    expect(lead).toMatchObject({ basis: "setting", leads: true });
    expect(other).toMatchObject({ basis: "setting", leads: false });
    const value = (key: string) =>
      envelope.figures.find((f) => f.key === `savingsRate.${key}`)?.value;
    expect(figureOf(envelope, lead?.figures[0])).toMatchObject({
      key: "savingsRate.withoutMatchRate",
      value: reading.withoutMatch.counted.rate,
      display: formatSavingsRate(reading.withoutMatch.counted.rate),
    });
    expect(figureOf(envelope, other?.figures[0])).toMatchObject({
      key: "savingsRate.withMatchRate",
      value: reading.withMatch.counted.rate,
    });
    expect(value("matchCounted")).toBe(false);
    expect(value("portfolioCounted")).toBe(true);
    expect(value("taxYear")).toBe(reading.year);
    expect(reading.verdict.level).toBe("yellow");
    expect(value("checkupLight")).toBe("Yellow");
    expect([value("greenBar"), value("yellowBar")]).toEqual(
      reading.verdict.bars,
    );
    expect(reading.withMatch.counted.rate).toBeGreaterThan(
      reading.withoutMatch.counted.rate,
    );
    expect(envelope.missing).toEqual([]);
  });

  it("sends the Contributions page's notes on rows it leaves out", async () => {
    const h = await household();
    seedContributionAccount(h.db, {
      personId: h.alex,
      accountType: "future_type",
    });
    const summary = await h.caller.contribution.computeSummary({});
    const reading = await h.caller.projection.readings.getSavingsRate();
    const envelope = await envelopeOfReading(reading);
    expect(summary.unknownTypeNotes).not.toEqual([]);
    expect(reading.notes).toEqual(summary.unknownTypeNotes);
    expect(envelope.notes).toEqual(untrustedAll(reading.notes, NOTE_LIMIT));
  });

  it("with no pay, still sends the notes", async () => {
    const t = await createTestCaller();
    cleanups.push(t.cleanup);
    const alex = await seedPerson(t.db, "Alex", "1985-03-01");
    seedContributionAccount(t.db, {
      personId: alex,
      accountType: "future_type",
    });
    const reading = await t.caller.projection.readings.getSavingsRate();
    const envelope = await envelopeOfReading(reading);
    expect(reading.notes).not.toEqual([]);
    expect(envelope.answers).toEqual([]);
    expect(envelope.notes).toEqual(untrustedAll(reading.notes, NOTE_LIMIT));
  });

  it("with no pay, sends the page's sentence and no rate", async () => {
    const t = await createTestCaller();
    cleanups.push(t.cleanup);
    const reading = await t.caller.projection.readings.getSavingsRate();
    const envelope = await envelopeOfReading(reading);
    expect(reading.leads).toBe("none");
    expect(envelope).toMatchObject({
      pageSays: { text: reading.sentence },
      answers: [],
      figures: [],
      missing: [
        { key: "pay", status: "notEntered", enterOn: { page: "Paycheck" } },
      ],
      notes: [],
    });
  });

  it("before a job's first check, says so and asks for no pay to be entered", async () => {
    const t = await createTestCaller();
    cleanups.push(t.cleanup);
    // Ledgr's clock reads Mar 7, 2026: the first check is Mar 13.
    const dee = await seedPerson(t.db, "Dee", "1988-05-05");
    seedJob(t.db, dee, {
      annualSalary: "60000",
      startDate: "2026-03-05",
      anchorPayDate: "2026-03-13",
    });
    const account = {
      institution: "Example Bank",
      accountLabel: "Dee's",
      parentCategory: "Portfolio",
    };
    const performanceAccountId = seedPerformanceAccount(t.db, {
      ...account,
      accountType: "brokerage",
    });
    t.db
      .insert(schema.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "0",
        totalContributions: "900",
        yearlyGainLoss: "0",
        endingBalance: "900",
        performanceAccountId,
      })
      .run();
    const own = seedContributionAccount(t.db, {
      personId: dee,
      jobId: null,
      accountType: "brokerage",
      parentCategory: "Portfolio",
      taxTreatment: "after_tax",
      performanceAccountId,
    });
    const value = seedContributionProfile(t.db, {
      contributionActiveFields: {
        contributionAccounts: {
          [String(own)]: {
            contributionMethod: "fixed_monthly",
            contributionValue: "300",
          },
        },
      },
    });
    t.db
      .insert(schema.appSettings)
      .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
      .run();
    const reading = await t.caller.projection.readings.getSavingsRate({
      viewMode: "ytd",
    });
    expect(reading.verdict.kind).toBe("noPayYet");
    expect(await envelopeOfReading(reading)).toMatchObject({
      pageSays: {
        text: "No pay counts so far this year, so there's no savings rate yet",
      },
      answers: [],
      missing: [],
    });
  });
});
