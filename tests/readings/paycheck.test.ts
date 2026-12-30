/**
 * The paycheck reading equals what the Paycheck and Contributions pages read today: the pay
 * summary as it stands, and each person's contributions per account, through payroll and
 * outside it, as the contribution summary resolves them. The paycheck tool carries every one,
 * on a household where one person saves only outside payroll.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  RETURN_NOT_COVERED,
  THIRD_ADULT_LEFT_OUT,
} from "@/lib/config/plan-exclusions";
import * as schema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";
import { personSavedIn } from "@/lib/pure/contributions/contributions-reading";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import type { Envelope } from "@/server/readings/envelope";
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

/** The paycheck tool's envelope for `reading`. */
const envelopeOfReading = async (reading: unknown) =>
  (await shapedBy(readingTool("paycheck"), reading)) as Envelope;

/** Each figure `name` sends: whose it is, as plain text, and its value. */
const sent = (envelope: Envelope, name: string) =>
  envelope.figures
    .filter((f) => f.key === `paycheck.${name}`)
    .map((f) => ({
      of: (f.of ?? []).map(({ name }) =>
        typeof name === "string" ? name : name.untrusted,
      ),
      value: f.value,
    }));

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** Alex ($150,000: a matched 401(k) through payroll and an IRA outside it), Sam ($80,000: an
 *  IRA outside payroll only) and a joint brokerage, under the active Contribution Profile. */
async function household() {
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const alex = await seedPerson(t.db, "Alex", "1985-03-01");
  const sam = await seedPerson(t.db, "Sam", "1987-08-01");
  const alexJob = seedJob(t.db, alex, { annualSalary: "150000" });
  seedJob(t.db, sam, { annualSalary: "80000" });
  const ira = { accountType: "ira", taxTreatment: "pre_tax" } as const;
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
      seedContributionAccount(t.db, { personId: alex, jobId: null, ...ira }),
      "fixed_annual",
      "6000",
    ],
    [
      seedContributionAccount(t.db, { personId: sam, jobId: null, ...ira }),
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
  const value = contributionProfileId;
  t.db
    .insert(schema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
    .run();
  // The household's return status (a W-4 never stands in for it).
  t.db
    .insert(schema.appSettings)
    .values({ key: SK_TAX_FILING_STATUS, value: "MFJ" })
    .run();
  return { ...t, alex, sam };
}

type Household = Awaited<ReturnType<typeof household>>;

/** What the two pages read today. */
async function pages({ caller }: Household) {
  const [pay, contributions] = await Promise.all([
    caller.paycheck.computeSummary({}),
    caller.contribution.computeSummary({}),
  ]);
  return { pay, contributions };
}

describe("the paycheck reading equals the pages", () => {
  it("sends the Paycheck page's pay summary as it stands", async () => {
    const h = await household();
    const { pay } = await pages(h);
    const { topic, contributions, ...reading } =
      await h.caller.projection.readings.getPaycheck();
    expect(topic).toBe("paycheck");
    expect(contributions.topic).toBe("contributions");
    expect(reading).toEqual(pay);
  });

  it("sends each Contributions card's figures, per person and joint", async () => {
    const h = await household();
    const { contributions: page } = await pages(h);
    const { contributions } = await h.caller.projection.readings.getPaycheck();
    const card = (a: (typeof page.jointAccountTypes)[number]) => ({
      label: a.accountType,
      accountType: a.categoryKey,
      parentCategory: a.parentCategory,
      employee: a.employeeContrib,
      throughPayroll: a.payrollDeductedContrib,
      outsidePayroll: a.nonPayrollContrib,
      fromBonus: a.bonusContrib,
      employerMatch: a.employerMatch,
      soFar: {
        ...a.soFar,
        money:
          a.soFar.notRecorded === "all"
            ? null
            : {
                employee: a.views.ytd.employeeContrib,
                employerMatch: a.views.ytd.employerMatch,
              },
      },
    });
    expect(contributions.people).toEqual(
      page.people.map((p) => ({
        pastAccounts: [],
        limits: p.accountTypes
          .filter((a) => a.limit > 0)
          .map((a) => ({
            label: expect.any(String),
            limit: a.limit,
            roomAfterPlan: a.views.projected.fundingMissing,
            roomToday:
              a.soFar.notRecorded === "all" ? null : a.views.ytd.fundingMissing,
            overBy: a.overBy,
          })),
        personId: p.person.id,
        name: p.person.name,
        status: "counted",
        accounts: p.accountTypes.map(card),
        totalWithoutMatch: p.totals.views.projected.totalWithoutMatch,
        totalWithMatch: p.totals.views.projected.totalWithMatch,
        views: {
          projected: personSavedIn(p.totals.views.projected),
          blended: personSavedIn(p.totals.views.blended),
          ytd: personSavedIn(p.totals.views.ytd),
        },
      })),
    );
    expect(contributions.joint).toEqual({
      accounts: page.jointAccountTypes.map(card),
      ...page.jointTotals,
    });
    expect(contributions.notes).toEqual(page.unknownTypeNotes);
  });

  it("counts money paid outside payroll at the Paycheck page's yearly amount for each row", async () => {
    const h = await household();
    const { pay, contributions: page } = await pages(h);
    const { contributions } = await h.caller.projection.readings.getPaycheck();
    for (const person of pay.people) {
      const resolved = page.people.find(
        (p) => p.person.id === person.person.id,
      );
      const outside = person.rawContribs
        .filter((row) => !isPaidThroughPayroll(row))
        .map(
          (row) =>
            resolved?.perContribData.find((d) => d.contribId === row.id)
              ?.annualAmount,
        );
      const sent = contributions.people.find(
        (p) => p.personId === person.person.id,
      );
      expect(sent?.accounts.reduce((n, a) => n + a.outsidePayroll, 0)).toBe(
        outside.reduce((n: number, a) => n + (a ?? Number.NaN), 0),
      );
    }
    // Sam saves only outside payroll: no deduction on the check, $3,000 a year all the same.
    const sam = contributions.people.find((p) => p.personId === h.sam);
    expect(sam).toMatchObject({
      accounts: [{ throughPayroll: 0, outsidePayroll: 3000, employee: 3000 }],
      totalWithoutMatch: 3000,
    });
    expect(
      pay.people.find((p) => p.person.id === h.sam)?.paycheck?.preTaxDeductions,
    ).toEqual([]);
  });

  // An IRA needs pay: a spouse's on a joint return counts (IRC 219(c)); a household with none has no room.
  it.each([
    { who: "a working spouse", spouseWorks: true, employee: 3000 },
    { who: "no pay in the household", spouseWorks: false, employee: 0 },
  ])("with no current job, sends a person's own IRA: $who", async (c) => {
    const t = await createTestCaller();
    cleanups.push(t.cleanup);
    const alex = await seedPerson(t.db, "Alex", "1985-03-01");
    if (c.spouseWorks) seedJob(t.db, alex, { annualSalary: "90000" });
    const sam = await seedPerson(t.db, "Sam", "1987-08-01");
    const ira = seedContributionAccount(t.db, {
      personId: sam,
      jobId: null,
      accountType: "ira",
    });
    const value = seedContributionProfile(t.db, {
      contributionActiveFields: {
        contributionAccounts: {
          [String(ira)]: {
            contributionMethod: "fixed_annual",
            contributionValue: "3000",
          },
        },
      },
    });
    t.db
      .insert(schema.appSettings)
      .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
      .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
      .run();
    t.db
      .insert(schema.appSettings)
      .values({ key: SK_TAX_FILING_STATUS, value: "MFJ" })
      .run();
    const reading = await t.caller.projection.readings.getPaycheck();
    expect(reading.contributions.people).toMatchObject([
      { personId: alex, status: c.spouseWorks ? "counted" : "noActiveJob" },
      {
        personId: sam,
        status: "counted",
        accounts: [{ employee: c.employee }],
      },
    ]);
  });

  it("says a person with no current job and no contribution of their own has none counted", async () => {
    const t = await createTestCaller();
    cleanups.push(t.cleanup);
    await seedPerson(t.db, "Alex", "1985-03-01");
    const envelope = await envelopeOfReading(
      await t.caller.projection.readings.getPaycheck(),
    );
    expect(sent(envelope, "contributionsCounted")).toEqual([
      { of: ["Alex"], value: false },
    ]);
    expect(sent(envelope, "employee")).toEqual([]);
  });
});

/** Cara, 37, is paid $120,000 twice a month and saves 5% in her 401(k): $250 a check, matched. On
 *  November 1, 2026 Performance holds 21 checks of it, and three are left. She plans $1,000 into an
 *  IRA with no record. A job that ended in June has $3,000 of hers in its own plan (`oldType`). */
async function cara(oldType: "401k" | "403b" = "401k") {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup, () => vi.useRealTimers());
  const personId = await seedPerson(t.db, "Cara", "1989-05-05");
  const jobAccount = (
    employerName: string,
    accountType: "401k" | "403b",
    endDate: string | null,
    own: number,
    employer: number,
  ) => {
    const jobId = seedJob(t.db, personId, {
      employerName,
      annualSalary: "120000",
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
      endDate,
    });
    const account = {
      institution: "Example Bank",
      accountLabel: `${employerName} plan`,
      ownerPersonId: personId,
    };
    const performanceAccountId = seedPerformanceAccount(t.db, {
      ...account,
      accountType,
    });
    const total = (own + employer).toFixed(2);
    t.db
      .insert(schema.accountPerformance)
      .values({
        ...account,
        year: 2026,
        beginningBalance: "0",
        totalContributions: total,
        employerContributions: employer.toFixed(2),
        figuresThrough: "2026-11-01",
        yearlyGainLoss: "0",
        endingBalance: total,
        parentCategory: "Retirement",
        performanceAccountId,
      })
      .run();
    return seedContributionAccount(t.db, {
      personId,
      jobId,
      accountType,
      performanceAccountId,
      employerMatchType: "percent_of_contribution",
      employerMatchValue: "100",
      employerMaxMatchPct: "0.06",
    });
  };
  jobAccount("Old Co", oldType, "2026-06-30", 3000, 0);
  const now = jobAccount("New Co", "401k", null, 5250, 5250);
  const ira = seedContributionAccount(t.db, {
    personId,
    jobId: null,
    accountType: "ira",
  });
  const value = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: {
        [String(now)]: {
          contributionMethod: "percent_of_salary",
          contributionValue: "5",
        },
        [String(ira)]: {
          contributionMethod: "fixed_annual",
          contributionValue: "1000",
        },
      },
    },
  });
  t.db
    .insert(schema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
    .onConflictDoUpdate({ target: schema.appSettings.key, set: { value } })
    .run();
  return t;
}

// 2026: $24,500 to a 401(k) (IRC 402(g)) and $7,500 to an IRA (IRC 219(b)(5)), Notice 2025-67.
describe("money in so far, and the room under each IRS limit", () => {
  it("sends the recorded money, an ended job's too, and the room it leaves", async () => {
    const { caller } = await cara();
    const envelope = await envelopeOfReading(
      await caller.projection.readings.getPaycheck(),
    );
    const values = (name: string) => sent(envelope, name).map((f) => f.value);
    expect(values("soFarEmployee").toSorted()).toEqual([3000, 5250]);
    expect(values("soFarEmployer").toSorted()).toEqual([0, 5250]);
    expect(
      sent(envelope, "soFarEmployee").find((f) => f.value === 3000)?.of[1],
    ).toMatch(/\(ended job\)$/);
    expect(values("yearLimit").toSorted()).toEqual([24_500, 7500]);
    // 24,500 − 5,250 − 3,000 in − 3 checks × 250; and 7,500 − 1,000 planned.
    expect(values("roomAfterPlan").toSorted()).toEqual([15_500, 6500]);
    // 24,500 − 5,250 − 3,000. The IRA's money isn't recorded, so its room today isn't known.
    expect(values("roomToday")).toEqual([16_250]);
    expect(values("overLimitBy")).toEqual([]);
  });

  it("sends one limit and one room for a 401(k) and a 403(b), which share it", async () => {
    const { caller } = await cara("403b");
    const envelope = await envelopeOfReading(
      await caller.projection.readings.getPaycheck(),
    );
    const values = (name: string) => sent(envelope, name).map((f) => f.value);
    expect(values("yearLimit").toSorted()).toEqual([24_500, 7500]);
    expect(values("roomAfterPlan").toSorted()).toEqual([15_500, 6500]);
    expect(values("roomToday")).toEqual([16_250]);
  });

  it("says an account with no record is not recorded, never $0", async () => {
    const { caller } = await cara();
    const envelope = await envelopeOfReading(
      await caller.projection.readings.getPaycheck(),
    );
    const [unknown] = sent(envelope, "soFarKnown");
    expect(unknown?.value).toBe("Not recorded");
    expect(sent(envelope, "soFarEmployee").map((f) => f.of)).not.toContainEqual(
      unknown?.of,
    );
  });
});

describe("paycheck meets the reading contract", () => {
  it("says why there is no household tax when two earners file two returns", async () => {
    const h = await household();
    h.db
      .update(schema.appSettings)
      .set({ value: "Single" })
      .where(eq(schema.appSettings.key, SK_TAX_FILING_STATUS))
      .run();
    const envelope = await envelopeOfReading(
      await h.caller.projection.readings.getPaycheck(),
    );
    expect(JSON.stringify(envelope.notes)).toContain(
      RETURN_NOT_COVERED.twoReturns,
    );
  });

  it("says a parent's own return isn't in the couple's tax", async () => {
    const h = await household();
    h.db
      .update(schema.appSettings)
      .set({ value: "MFJ" })
      .where(eq(schema.appSettings.key, SK_TAX_FILING_STATUS))
      .run();
    await seedPerson(h.db, "Robin", "1955-02-11");
    const envelope = await envelopeOfReading(
      await h.caller.projection.readings.getPaycheck(),
    );
    expect(sent(envelope, "federalIncomeTax")).toHaveLength(1);
    expect(JSON.stringify(envelope.notes)).toContain(THIRD_ADULT_LEFT_OUT);
  });

  it("carries every account's contributions through payroll and outside it", async () => {
    const h = await household();
    const reading = await h.caller.projection.readings.getPaycheck();
    const envelope = await envelopeOfReading(reading);
    const { people, joint } = reading.contributions;
    const fields = [
      "employee",
      "throughPayroll",
      "outsidePayroll",
      "fromBonus",
      "employerMatch",
    ] as const;
    const groups = [
      ...people.map((p) => ({ of: [p.name], ...p })),
      { of: ["Joint accounts"], ...joint },
    ];
    for (const field of fields)
      expect(sent(envelope, field), field).toEqual(
        groups.flatMap((g) =>
          g.accounts.map((a) => ({ of: [...g.of, a.label], value: a[field] })),
        ),
      );
    expect(sent(envelope, "totalWithMatch")).toEqual(
      groups.map((g) => ({ of: g.of, value: g.totalWithMatch })),
    );
    const [samIra] = people.find((p) => p.name === "Sam")?.accounts ?? [];
    expect(sent(envelope, "outsidePayroll")).toContainEqual({
      of: ["Sam", samIra?.label],
      value: 3000,
    });
    expect(envelope.answers).toEqual([
      {
        basis: "setting",
        leads: true,
        figures: envelope.figures.map((f) => f.id),
      },
    ]);
  });

  it("carries each person's paycheck, each deduction under its name, and the household's tax", async () => {
    const h = await household();
    const reading = await h.caller.projection.readings.getPaycheck();
    const envelope = await envelopeOfReading(reading);
    const checks = reading.people.flatMap((p) =>
      p.paycheck ? [{ name: p.person.name, check: p.paycheck }] : [],
    );
    expect(sent(envelope, "netPay")).toEqual(
      checks.map((c) => ({ of: [c.name], value: c.check.netPay })),
    );
    expect(sent(envelope, "preTaxDeduction")).toEqual(
      checks.flatMap((c) =>
        c.check.preTaxDeductions.map((d) => ({
          of: [c.name, d.name],
          value: d.amount,
        })),
      ),
    );
    expect(sent(envelope, "federalAndFicaTax")).toEqual([
      { of: [], value: reading.householdTax?.totalTax },
    ]);
    expect(sent(envelope, "taxYear")).toEqual([
      { of: [], value: reading.taxYear },
    ]);
    expect(envelope.leavesOut.join(" ")).toContain("State and local");
  });
});
