/**
 * Money in so far this year when a job starts or ends during it, and since the last Performance
 * update. Invented households: Ana earns $100,000 and Ben $90,000, both paid every two weeks.
 */
import "../../../routers/setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  seedAppSetting,
  seedPerson,
  seedJob,
  seedPerformanceAccount,
  seedContributionProfile,
} from "../../../routers/setup";
import { createTestCaller } from "../../../routers/setup-app";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import { roundToCents } from "@/lib/utils/math";

type Person = "Ana" | "Ben";
type Job = {
  who: Person;
  startDate: string;
  endDate?: string;
  anchorPayDate?: string;
};
type Row = {
  /** The account it pays into. */
  account: string;
  /** Its job's place in the list, or the person whose own row it is. */
  paidBy: number | Person;
  isActive?: boolean;
  /** A flat employer amount a year. */
  employer?: string;
} & ({ percent: string } | { monthly: string } | { perCheck: string });
type Known = {
  updated?: string;
  feed?: { account: string; posted: string };
};

const SALARY = { Ana: "100000", Ben: "90000" };
const METHOD = {
  percent: "percent_of_salary",
  monthly: "fixed_monthly",
  perCheck: "fixed_per_period",
};

const open: Awaited<ReturnType<typeof createTestCaller>>[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.cleanup();
  vi.useRealTimers();
});

/** The household's caller on `day`, each account's dollars recorded for `year` in `recorded`. */
async function household(
  day: Date,
  jobs: Job[],
  rows: Row[],
  recorded: Record<string, string>,
  year = day.getFullYear(),
  /** Accounts whose Performance row is inactive. */
  inactive: string[] = [],
  /** When Performance was last updated, and an account's feed with its one deposit. */
  { updated, feed }: Known = {},
) {
  vi.useFakeTimers({ toFake: ["Date"], now: day });
  const t = await createTestCaller();
  open.push(t);
  const { db } = t;
  if (updated) seedAppSetting(db, "performance_last_updated", updated);
  const people = new Map<Person, number>();
  for (const { who } of jobs)
    if (!people.has(who)) people.set(who, await seedPerson(db, who));
  const jobIds = jobs.map(({ who, ...dates }) =>
    seedJob(db, people.get(who)!, {
      annualSalary: SALARY[who],
      anchorPayDate: null,
      ...dates,
    }),
  );
  const accounts = new Map<string, number>();
  for (const [accountLabel, totalContributions] of Object.entries(recorded)) {
    const id = seedPerformanceAccount(db, {
      institution: "Example Bank",
      accountLabel,
    });
    accounts.set(accountLabel, id);
    db.insert(sqliteSchema.accountPerformance)
      .values({
        year,
        institution: "Example Bank",
        accountLabel,
        beginningBalance: "0",
        totalContributions,
        employerContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: totalContributions,
        parentCategory: "Retirement",
        performanceAccountId: id,
        isActive: !inactive.includes(accountLabel),
      })
      .run();
  }
  if (feed) {
    const { id: simplefinAccountId } = db
      .insert(sqliteSchema.simplefinAccounts)
      .values({
        externalAccountId: "feed",
        orgName: "Example Bank",
        accountName: feed.account,
        lastBalance: "8000",
        linkedPerformanceAccountId: accounts.get(feed.account)!,
      })
      .returning({ id: sqliteSchema.simplefinAccounts.id })
      .get();
    db.insert(sqliteSchema.investmentTransactions)
      .values({
        simplefinAccountId,
        externalId: "deposit",
        posted: feed.posted,
        amount: "500",
        description: "CONTRIBUTION",
        pending: false,
      })
      .run();
  }
  const amounts: Record<string, Record<string, string>> = {};
  for (const { account, paidBy, isActive, employer, ...amount } of rows) {
    const jobId = typeof paidBy === "number" ? jobIds[paidBy]! : null;
    const who = typeof paidBy === "number" ? jobs[paidBy]!.who : paidBy;
    const { id } = db
      .insert(sqliteSchema.contributionAccounts)
      .values({
        personId: people.get(who)!,
        jobId,
        accountType: "brokerage",
        parentCategory: "Retirement",
        taxTreatment: "after_tax",
        employerMatchType: employer ? "fixed_annual" : "none",
        employerMatchValue: employer ?? null,
        performanceAccountId: accounts.get(account)!,
        isActive: isActive ?? true,
      })
      .returning({ id: sqliteSchema.contributionAccounts.id })
      .get();
    const [[unit, contributionValue]] = Object.entries(amount) as [
      [keyof typeof METHOD, string],
    ];
    amounts[String(id)] = {
      contributionMethod: METHOD[unit],
      contributionValue,
    };
  }
  const value = seedContributionProfile(db, {
    contributionActiveFields: { contributionAccounts: amounts, deductions: {} },
  });
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_CONTRIB_PROFILE_ID, value })
    .onConflictDoUpdate({
      target: sqliteSchema.appSettings.key,
      set: { value },
    })
    .run();
  return t.caller;
}

/** "Saved so far this year" for a household. */
const savedSoFar = async (...args: Parameters<typeof household>) =>
  (await household(...args)).investments.computeSavingsThisYear();

describe("the estimate for an account with nothing recorded", () => {
  const SEP_30 = new Date(2026, 8, 30, 12);
  const sinceJuly: Job = { who: "Ben", startDate: "2026-07-01" };
  const tenPercent: Row = { account: "Plan", paidBy: 0, percent: "10" };
  // 10% of $90,000 is $9,000 a year. Jul 1 to Sep 30 is 92 days of 365, and Jan 1 to Sep 30 is 273.
  const SINCE_JULY = 2_268.49;
  const SINCE_JANUARY = 6_731.51;

  it("is $0 for a job started in December that has paid no check", async () => {
    const r = await savedSoFar(
      new Date(2026, 11, 19, 12),
      [{ who: "Ben", startDate: "2026-12-14", anchorPayDate: "2026-12-25" }],
      [tenPercent],
      { Plan: "0" },
    );
    expect(r.total.saved).toBe(0);
  });

  it.each([
    { name: "from a job's first day", row: tenPercent, saved: SINCE_JULY },
    {
      // $100 a check is $2,600 a year.
      name: "from the first day for a person's own amount from each check",
      row: { account: "Plan", paidBy: "Ben" as const, perCheck: "100" },
      saved: 655.34,
    },
    {
      // $500 a month is $6,000 a year, whatever job they hold.
      name: "from January for a person's own monthly amount",
      row: { account: "Plan", paidBy: "Ben" as const, monthly: "500" },
      saved: 4_487.67,
    },
  ])("counts $name", async ({ row, saved }) => {
    const r = await savedSoFar(SEP_30, [sinceJuly], [row], { Plan: "0" });
    expect(r.total.saved).toBeCloseTo(saved, 2);
  });

  const oldJob = { startDate: "2020-01-01", endDate: "2026-06-30" };
  const both: Job[] = [sinceJuly, { who: "Ben", ...oldJob }];
  it.each([
    { name: "its row still pays it", old: [{ ...tenPercent, paidBy: 1 }] },
    {
      name: "its row is inactive",
      old: [{ ...tenPercent, paidBy: 1, isActive: false }],
    },
    { name: "its row moved to the new job", old: [] },
  ])(
    "counts from January when this year's earlier job paid the account: $name",
    async ({ old }) => {
      const rows = [tenPercent, ...old];
      const r = await savedSoFar(SEP_30, both, rows, { Plan: "0" });
      expect(r.accounts[0]!.saved).toBeCloseTo(SINCE_JANUARY, 2);
    },
  );

  it("counts from July when the earlier job paid another account", async () => {
    const r = await savedSoFar(
      SEP_30,
      both,
      [tenPercent, { ...tenPercent, account: "Old plan", paidBy: 1 }],
      { Plan: "0", "Old plan": "4000" },
    );
    const plan = r.accounts.find((a) => a.planYear > 0);
    expect(plan!.saved).toBeCloseTo(SINCE_JULY, 2);
  });

  it("fills last year whole when the account's job changed on Jan 1", async () => {
    const jobs: Job[] = [
      { who: "Ben", startDate: "2027-01-04" },
      { who: "Ben", startDate: "2020-01-01", endDate: "2026-12-31" },
    ];
    const caller = await household(
      new Date(2027, 0, 5, 12),
      jobs,
      [tenPercent, { ...tenPercent, paidBy: 1 }],
      { Plan: "0" },
      2026,
    );
    const { accounts } = await caller.investments.listPerformanceSuggestions({
      year: 2026,
    });
    expect(accounts[0]!.suggested.employeeContrib).toBe(9_000);
  });

  it.each([
    // $6,000 a year × the 184 days from Jun 30 to Dec 31 ÷ 365.
    { end: "2027-01-10", fill: 6_024.66 },
    { end: "2026-11-30", fill: 3_000 },
  ])(
    "fills last year with the monthly amount of a job held to its end (ended $end)",
    async ({ end, fill }) => {
      const caller = await household(
        new Date(2027, 0, 20, 12),
        [{ who: "Ben", startDate: "2020-01-01", endDate: end }],
        [{ account: "Plan", paidBy: 0, monthly: "500" }],
        { Plan: "3000" },
        2026,
        [],
        { updated: "2026-06-30T12:00:00Z" },
      );
      const { accounts } = await caller.investments.listPerformanceSuggestions({
        year: 2026,
      });
      expect(accounts[0]!.suggested.employeeContrib).toBeCloseTo(fill, 2);
    },
  );

  it("counts each person's part of one account from their own job's first day", async () => {
    const r = await savedSoFar(
      SEP_30,
      [sinceJuly, { who: "Ana", startDate: "2020-01-01" }],
      // Ana's 5% of $100,000 since January: $5,000 × 273 ÷ 365.
      [tenPercent, { account: "Plan", paidBy: 1, percent: "5" }],
      { Plan: "0" },
    );
    expect(r.total.saved).toBeCloseTo(SINCE_JULY + 3_739.73, 2);
  });
});

describe("the household's total beside an ended job's account", () => {
  const ana: Job = { who: "Ana", startDate: "2020-01-01" };
  const payroll: Row = { account: "Plan", paidBy: 0, percent: "5" };
  const old: Row = { account: "Old plan", paidBy: 1, percent: "10" };
  /** The total on Dec 31, and what it counts beside Ana's own account. */
  const total = async (endDate: string, rows: Row[], inactive?: string[]) => {
    const ended: Job = { who: "Ben", startDate: "2020-01-01", endDate };
    const r = await savedSoFar(
      new Date(2026, 11, 31, 12),
      [ana, ended],
      rows,
      { Plan: "0", "Old plan": "4400" },
      2026,
      inactive,
    );
    // 5% of Ana's $100,000, a whole year of it by Dec 31.
    return { r, beside: roundToCents(r.total.saved - 5_000) };
  };

  it("counts the money an ended job put in this year", async () => {
    const { r, beside } = await total("2026-06-30", [payroll, old]);
    expect(beside).toBe(4_400);
    expect(r.total).toMatchObject({ planYear: 5_000, status: "met" });
  });

  it("counts it when the account's Performance row is inactive", async () => {
    const rows = [payroll, old];
    const { beside } = await total("2026-06-30", rows, ["Old plan"]);
    expect(beside).toBe(4_400);
  });

  it.each([
    { name: "the job ended last year", end: "2025-11-28", rows: [old] },
    { name: "no contribution pays into it", end: "2026-06-30", rows: [] },
    {
      // Its plan has no job to stop it: $500 a month, $6,000 a year, with $4,400 in.
      name: "the job ended last year and its monthly amount is still set",
      end: "2025-11-28",
      rows: [{ account: "Old plan", paidBy: 1, monthly: "500" }],
    },
  ])("leaves it on its own line when $name", async ({ end, rows }) => {
    const { r, beside } = await total(end, [payroll, ...rows]);
    expect(beside).toBe(0);
    expect(r.total).toMatchObject({ planYear: 5_000, status: "met" });
    expect(r.accounts).toHaveLength(2);
  });
});

describe("the plan since an account's money was last known", () => {
  const DEC_4 = new Date(2026, 11, 4, 12);
  const SEP_30 = "2026-09-30T12:00:00Z";
  const ana: Job = {
    who: "Ana",
    startDate: "2020-01-01",
    anchorPayDate: "2026-01-02",
  };
  // 5% of $100,000 over 26 checks is $192.31 a check.
  const fivePercent: Row = { account: "Plan", paidBy: 0, percent: "5" };
  /** The account's pace on `day`; its one Performance row is inactive unless `active`. */
  const plan = async (
    day: Date,
    job: Job,
    row: Row,
    recorded: string,
    known: Known,
    active = false,
  ) => {
    const r = await savedSoFar(
      day,
      [job],
      [row],
      { Plan: recorded },
      2026,
      active ? [] : ["Plan"],
      known,
    );
    return r.accounts[0]!;
  };

  it.each([
    // Checks on Oct 9 and 23, Nov 6 and 20, and Dec 4.
    { updated: SEP_30, unposted: 961.54 },
    { updated: "2026-12-04T12:00:00Z", unposted: 0 },
  ])(
    "counts the checks since the last update ($updated) with only inactive rows",
    async ({ updated, unposted }) => {
      const p = await plan(DEC_4, ana, fivePercent, "3500", { updated });
      expect(p).toMatchObject({ saved: 3_500, unposted });
      // One check is left: Dec 18.
      expect(p.yearEnd).toBeCloseTo(3_500 + unposted + 192.31, 1);
    },
  );

  it("counts nothing since when Performance was never stamped", async () => {
    const p = await plan(DEC_4, ana, fivePercent, "3500", {});
    expect(p).toMatchObject({ saved: 3_500, unposted: 0 });
  });

  it("counts the months since the update though the account's feed shows December's deposit", async () => {
    const p = await plan(
      DEC_4,
      ana,
      { account: "Plan", paidBy: 0, monthly: "500" },
      "4500",
      { updated: SEP_30, feed: { account: "Plan", posted: "2026-12-02" } },
    );
    // October and November; December counts from the 15th.
    expect(p).toMatchObject({ saved: 4_500, unposted: 1_000, yearEnd: 6_000 });
  });

  it.each([
    // 10% of $90,000 over 26 checks is $346.15: Oct 30, Nov 13 and Nov 27, then Dec 11 and 25.
    {
      name: "a percent of pay",
      row: { account: "Plan", paidBy: 0, percent: "10" },
      unposted: 1_038.46,
      left: 692.31,
    },
    {
      name: "a person's own amount from each check",
      row: { account: "Plan", paidBy: "Ben" as const, perCheck: "100" },
      unposted: 300,
      left: 200,
    },
    // November, then December.
    {
      name: "a monthly amount",
      row: { account: "Plan", paidBy: 0, monthly: "500" },
      unposted: 500,
      left: 500,
    },
  ])(
    "counts a job started since the update from its first day: $name",
    async ({ row, unposted, left }) => {
      const p = await plan(
        DEC_4,
        { who: "Ben", startDate: "2026-10-19", anchorPayDate: "2026-10-30" },
        row,
        "0",
        { updated: SEP_30 },
      );
      expect(p.unposted).toBeCloseTo(unposted, 1);
      expect(p.yearEnd).toBeCloseTo(unposted + left, 1);
    },
  );

  it("counts a job started since a feed's latest transaction from its first day", async () => {
    // $346.15 on Nov 13 and Nov 27.
    const p = await plan(
      DEC_4,
      { who: "Ben", startDate: "2026-11-02", anchorPayDate: "2026-11-13" },
      { account: "Plan", paidBy: 0, percent: "10" },
      "0",
      { feed: { account: "Plan", posted: "2026-10-30" } },
      true,
    );
    expect(p.unposted).toBeCloseTo(692.31, 1);
  });

  it.each([
    // $100 a check. The old job's last one is Oct 9; the new job's are Oct 30, Nov 13 and 27.
    { name: "no job since", since: [], unposted: 100 },
    {
      name: "a new job since",
      since: [{ startDate: "2026-10-19", anchorPayDate: "2026-10-30" }],
      unposted: 400,
    },
    {
      // Oct 9, then the second job's Oct 16 and 30, Nov 13 and 27.
      name: "a second job that began before the first one ended",
      since: [{ startDate: "2026-09-01", anchorPayDate: "2026-09-04" }],
      unposted: 500,
    },
  ])(
    "counts a person's own amount through their earlier job's last check: $name",
    async ({ since, unposted }) => {
      const earlier = {
        startDate: "2020-01-01",
        endDate: "2026-10-10",
        anchorPayDate: "2026-01-02",
      };
      const r = await savedSoFar(
        DEC_4,
        [earlier, ...since].map((dates) => ({ who: "Ben" as const, ...dates })),
        [{ account: "Plan", paidBy: "Ben", perCheck: "100" }],
        { Plan: "2000" },
        2026,
        ["Plan"],
        { updated: SEP_30 },
      );
      expect(r.accounts[0]!.unposted).toBeCloseTo(unposted, 1);
    },
  );

  it.each([
    // $500 a month to the 21st of 26 checks, Oct 9: 9.69 months, 9 of them done by Sep 30.
    { end: "2026-10-10", updated: SEP_30, unposted: 346.15 },
    { end: "2026-03-31", updated: SEP_30, unposted: 0 },
    { end: "2025-11-28", updated: "2025-12-20T12:00:00Z", unposted: 0 },
  ])(
    "stops an ended job's monthly amount at its last check (ended $end)",
    async ({ end, updated, unposted }) => {
      const p = await plan(
        DEC_4,
        { ...ana, endDate: end },
        { account: "Plan", paidBy: 0, monthly: "500" },
        "1000",
        { updated },
      );
      expect(p.unposted).toBeCloseTo(unposted, 1);
      // Nothing more is planned: the year ends with what went in.
      expect(p.yearEnd).toBeCloseTo(1_000 + unposted, 1);
      expect(p.planYear).toBe(0);
    },
  );

  it.each([
    { name: "a monthly amount", row: { monthly: "500" } },
    {
      name: "a flat employer amount",
      row: { percent: "10", employer: "1200" },
    },
  ])(
    "plans nothing more once the job has ended, with no feed: $name",
    async ({ row }) => {
      const p = await plan(
        DEC_4,
        { ...ana, endDate: "2026-06-30" },
        { account: "Plan", paidBy: 0, ...row },
        "3000",
        { updated: "2026-06-30T12:00:00Z" },
        true,
      );
      expect(p).toMatchObject({ saved: 3_000, yearEnd: 3_000, planYear: 0 });
    },
  );

  it("adds nothing for a feed that has sent no transaction this year", async () => {
    // Typed by hand since: the plan since January is in the recorded money.
    const p = await plan(
      DEC_4,
      ana,
      fivePercent,
      "4615",
      { feed: { account: "Plan", posted: "2025-06-13" } },
      true,
    );
    expect(p).toMatchObject({ saved: 4_615, unposted: 0 });
  });

  it("counts nothing yet for a job that starts after today", async () => {
    const p = await plan(
      DEC_4,
      { who: "Ben", startDate: "2026-12-14", anchorPayDate: "2026-12-25" },
      { account: "Plan", paidBy: 0, monthly: "500" },
      "1000",
      { updated: SEP_30 },
    );
    expect(p.unposted).toBe(0);
  });

  it("counts a check paid on Jan 1 when the last update was last year", async () => {
    // Checks on Jan 1 and Jan 15. The year has 27, and a brokerage row takes all of them:
    // 5,000 ÷ 26 × 27 = 5,192.31.
    const p = await plan(
      new Date(2026, 0, 20, 12),
      { ...ana, anchorPayDate: "2026-01-01" },
      fivePercent,
      "0",
      { updated: "2025-12-20T12:00:00Z" },
    );
    expect(p.unposted).toBeCloseTo(384.62, 1);
    expect(p.yearEnd).toBeCloseTo(5_192.31, 1);
  });
});
