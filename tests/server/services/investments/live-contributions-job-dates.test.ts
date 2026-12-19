/**
 * Money in so far this year when a job starts or ends during it, for tracked accounts with no
 * feed. Invented households: Ana earns $100,000 and Ben $90,000, both paid every two weeks.
 */
import "../../../routers/setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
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
} & ({ percent: string } | { monthly: string } | { perCheck: string });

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
) {
  vi.useFakeTimers({ toFake: ["Date"], now: day });
  const t = await createTestCaller();
  open.push(t);
  const { db } = t;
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
  const amounts: Record<string, Record<string, string>> = {};
  for (const { account, paidBy, isActive, ...amount } of rows) {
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
        employerMatchType: "none",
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
