/**
 * The room left in a limited account, from what is typed to what the pages show and a save allows:
 * the limit, less the money in so far, less the money planned on the paychecks left. One invented
 * household, worked by hand from the 2026 limit (24,500 to a 401(k): IRC 402(g), Notice 2025-67).
 *
 * Cara, 37, is paid $120,000 twice a month: $5,000 a check, 24 checks. On November 1, 2026, 21 are
 * paid and three are left. She has saved 5% in her 401(k) since January, and the employer matches
 * it dollar for dollar up to 6% of pay: 21 × $250 = $5,250 each is in.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { autoMaxView } from "@/lib/pure/contributions/auto-max";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import { contributionRouter } from "@/server/routers/contribution";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { paycheckRouter } from "@/server/routers/paycheck";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  contributionProfile: contributionProfileRouter,
  paycheck: paycheckRouter,
});

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

/** `recorded`: what Performance holds through November 1, hers and the employer's. `mainPay`: a job
 *  held beside this one, paying more, so Paycheck shows that one. */
async function cara(
  recorded: { own: number; employer: number },
  mainPay?: string,
) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const personId = await seedPerson(t.db, "Cara", "1989-05-05");
  if (mainPay)
    seedJob(t.db, personId, {
      employerName: "Main Co",
      annualSalary: mainPay,
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
      startDate: "2015-01-01",
    });
  const jobId = seedJob(t.db, personId, {
    annualSalary: "120000",
    payPeriod: "semimonthly",
    w4FilingStatus: "Single",
  });
  const account = {
    institution: "Example Bank",
    accountLabel: "Cara 401k",
    ownerPersonId: personId,
  };
  const performanceAccountId = seedPerformanceAccount(t.db, {
    ...account,
    accountType: "401k",
  });
  const total = (recorded.own + recorded.employer).toFixed(2);
  t.db
    .insert(sqliteSchema.accountPerformance)
    .values({
      ...account,
      year: 2026,
      beginningBalance: "0",
      totalContributions: total,
      employerContributions: recorded.employer.toFixed(2),
      figuresThrough: "2026-11-01",
      yearlyGainLoss: "0",
      endingBalance: total,
      parentCategory: "Retirement",
      performanceAccountId,
    })
    .run();
  const accountId = seedContributionAccount(t.db, {
    personId,
    jobId,
    performanceAccountId,
    accountType: "401k",
    employerMatchType: "percent_of_contribution",
    employerMatchValue: "100",
    employerMaxMatchPct: "0.06",
  });
  const percent = (contributionValue: string) => ({
    contributionValue,
    contributionMethod: "percent_of_salary" as const,
  });
  const profileId = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: { [String(accountId)]: percent("5") },
    },
  });
  t.db
    .insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
    .onConflictDoUpdate({
      target: sqliteSchema.appSettings.key,
      set: { value: profileId },
    })
    .run();
  return {
    save: (value: string) =>
      t.caller.contributionProfile.setAccountActiveFields({
        profileId,
        accountId,
        fields: percent(value),
      }),
    /** Federal tax withheld so far. */
    async withheld() {
      const { people } = await t.caller.paycheck.computeSummary();
      return householdWithheldSoFar(people).federal;
    },
    /** The contribution as Contributions shows it, its card's Auto Maximize line, and Paycheck's
     *  deduction on the next check. */
    async shown() {
      const contributions = await t.caller.contribution.computeSummary();
      const person = contributions.people[0]!;
      const pay = (await t.caller.paycheck.computeSummary()).people[0]!;
      const row = pay.rawContribs.find((r) => r.id === accountId)!;
      return {
        checksLeft: person.checksLeft,
        card: person.perContribData[0]!,
        views: person.accountTypes[0]!.views,
        totals: person.totals.views,
        autoMax: autoMaxView({
          row: { ...row, accountType: "401k" },
        }),
        perCheck: pay.paycheck!.preTaxDeductions.find((d) => d.amount > 0)
          ?.amount,
      };
    },
  };
}

/** Ari, 37, left a $120,000 job on June 30, 2026 for one at $144,000 from July 1, both paid twice a
 *  month, saving 10% in each 401(k), with nothing recorded. 12 × $500 = $6,000 went in at the first;
 *  the second pays 12 checks of $6,000 this year, nine of them by November 1. */
async function ari() {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 1, 12) });
  const t = await createTestCaller();
  cleanups.push(t.cleanup);
  const personId = await seedPerson(t.db, "Ari", "1989-05-05");
  const accountAt = (
    employerName: string,
    annualSalary: string,
    dates: { startDate: string; endDate?: string },
  ) => {
    const jobId = seedJob(t.db, personId, {
      employerName,
      annualSalary,
      payPeriod: "semimonthly",
      w4FilingStatus: "Single",
      ...dates,
    });
    return seedContributionAccount(t.db, {
      personId,
      jobId,
      accountType: "401k",
    });
  };
  const oldId = accountAt("Old Co", "120000", {
    startDate: "2020-01-01",
    endDate: "2026-06-30",
  });
  const newId = accountAt("New Co", "144000", { startDate: "2026-07-01" });
  const percent = (contributionValue: string) => ({
    contributionValue,
    contributionMethod: "percent_of_salary" as const,
  });
  const profileId = seedContributionProfile(t.db, {
    contributionActiveFields: {
      contributionAccounts: {
        [String(oldId)]: percent("10"),
        [String(newId)]: percent("10"),
      },
    },
  });
  t.db
    .insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId })
    .onConflictDoUpdate({
      target: sqliteSchema.appSettings.key,
      set: { value: profileId },
    })
    .run();
  return {
    save: (value: string) =>
      t.caller.contributionProfile.setAccountActiveFields({
        profileId,
        accountId: newId,
        fields: percent(value),
      }),
    async card() {
      const { people } = await t.caller.contribution.computeSummary();
      return people[0]!.accountTypes.find((a) => !a.endedJob)!;
    },
  };
}

describe("the room left after a job change", () => {
  it("counts the first job's $6,000 in every view: $11,300 is left, not $17,300", async () => {
    const { projected, blended, ytd } = (await (await ari()).card()).views;
    expect(projected.employeeContrib).toBe(7_200);
    // 24,500 − 6,000 − 7,200; so far, 24,500 − 6,000 − 9 × 600.
    expect(projected.fundingMissing).toBe(11_300);
    expect(blended.fundingMissing).toBe(11_300);
    expect(ytd.fundingMissing).toBe(13_100);
  });

  it("80% of the three checks left is $1,300 over: refused, and 70% saves", async () => {
    const { save } = await ari();
    await expect(save("80")).rejects.toThrow("$1,300 over the IRS limit");
    await save("70");
  });
});

describe("the room left after a rate change on November 1", () => {
  const SINCE_JANUARY = { own: 5_250, employer: 5_250 };

  it("5% since January is $6,000 this year, and 100% of the checks left is $20,250", async () => {
    const { shown } = await cara(SINCE_JANUARY);
    const now = await shown();
    expect(now.checksLeft).toBe(3);
    // 5,250 + 3 × 250, matched dollar for dollar.
    expect(now.card).toMatchObject({
      annualAmount: 6_000,
      employerMatchAnnual: 6_000,
    });
    // Three checks of $5,000 can bring $15,000 more, $4,250 under the limit.
    expect(now.autoMax.target).toMatchObject({
      currentThisYear: 6_000,
      target: 100,
      targetThisYear: 20_250,
    });
    expect(now.perCheck).toBe(250);
  });

  it("20% from November 1 is $8,250 this year, not $24,000, with $6,150 of match", async () => {
    const { save, shown } = await cara(SINCE_JANUARY);
    await save("20");
    const now = await shown();
    // 5,250 + 3 × 1,000; the match on 6% of three checks: 5,250 + 3 × 300.
    expect(now.card).toMatchObject({
      annualAmount: 8_250,
      employerMatchAnnual: 6_150,
    });
    expect(now.perCheck).toBe(1_000);
  });

  it("20% from November 1 is 20% of pay in Projected, and its room counts the money in", async () => {
    const { save, shown } = await cara(SINCE_JANUARY);
    await save("20");
    const { views, totals, card } = await shown();
    // Paycheck's row shows the same match.
    expect(card.employerMatch).toEqual({
      projected: 7_200,
      blended: 6_150,
      ytd: 5_250,
    });
    // Projected: 24 × 1,000, matched on 6% of 120,000. Year-end: the money in and three checks.
    expect(views).toMatchObject({
      projected: { employeeContrib: 24_000, employerMatch: 7_200 },
      blended: { employeeContrib: 8_250, employerMatch: 6_150 },
      ytd: { employeeContrib: 5_250, employerMatch: 5_250 },
    });
    expect(totals.projected).toMatchObject({
      totalWithoutMatch: 24_000,
      compensation: 120_000,
    });
    // 24,500 − 8,250, as at Year-end; so far, 24,500 − 5,250.
    expect(views.projected.fundingMissing).toBe(16_250);
    expect(views.blended.fundingMissing).toBe(16_250);
    expect(views.ytd.fundingMissing).toBe(19_250);
  });

  it("50% from November 1, $12,750 this year, saves", async () => {
    const { save, shown } = await cara(SINCE_JANUARY);
    await save("50");
    expect((await shown()).card.annualAmount).toBe(12_750);
  });

  it("a recorded $0 is none in: 5% is $750 this year, and 100% of three checks saves", async () => {
    const { save, shown } = await cara({ own: 0, employer: 0 });
    expect((await shown()).card).toMatchObject({
      annualAmount: 750,
      employerMatchAnnual: 750,
    });
    await save("100");
    expect((await shown()).card.annualAmount).toBe(15_000);
  });

  it("with $23,000 in, 20% more is $1,500 over: refused, and 10% saves", async () => {
    // 24,500 − 23,000 = 1,500 of room: 10% of three $5,000 checks.
    const { save } = await cara({ own: 23_000, employer: 5_250 });
    await expect(save("20")).rejects.toThrow(
      "$1,500 over the IRS limit — set it to at most 10% of pay.",
    );
    await save("10");
  });

  it("at the limit, the checks already paid still had it taken before tax", async () => {
    // $24,500 is in and the checks to come take nothing: each of the 21 checks paid took
    // $1,166.67. A year of $3,833.33 checks is $92,000, $75,900 of it taxed: $1,240 + $4,560 +
    // 22% of $25,500 = $11,410, and 21/24 of that is $9,983.75.
    const maxed = { own: 24_500, employer: 5_250 };
    const alone = await cara(maxed);
    expect(await alone.withheld()).toBeCloseTo(9_983.75, 0);
    expect((await alone.shown()).perCheck).toBeUndefined();
    // Beside a $200,000 job, this one withheld the same. The other: $183,900 taxed, $1,240 + $4,560
    // + $12,166 + 24% of $78,200 = $36,734, and 21/24 of that is $32,142.25.
    const beside = await (await cara(maxed, "200000")).withheld();
    expect(beside).toBeCloseTo(32_142.25 + 9_983.75, 0);
  });
});
