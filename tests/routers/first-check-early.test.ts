/**
 * jobs.setFirstCheckEarly, and what the pick moves. Made up and worked by hand: Robin, single, earns
 * $130,000, paid every two weeks, $5,000 a check, and puts 30% in a 401(k), so the year's $24,500
 * limit holds it.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedActiveContributions,
  seedContributionAccount,
  seedJob,
  seedPerson,
  viewerSession,
} from "./setup";
import { contributionRouter } from "@/server/routers/contribution";
import { jobsProcedures } from "@/server/routers/jobs";
import { paycheckRouter } from "@/server/routers/paycheck";
import { withCaller } from "../helpers/with-caller";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  ...jobsProcedures,
  contribution: contributionRouter,
  paycheck: paycheckRouter,
});

const goTo = (day: string) =>
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date(`${day}T18:00:00Z`),
  });
afterEach(() => vi.useRealTimers());

type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];

async function robin(
  known: string,
  body: (jobId: number, caller: Caller) => Promise<void>,
) {
  await withCaller(createTestCaller, async ({ caller, db }) => {
    const personId = await seedPerson(db, "Robin", "1990-05-05");
    const jobId = seedJob(db, personId, {
      annualSalary: "130000",
      payPeriod: "biweekly",
      anchorPayDate: known,
      w4FilingStatus: "Single",
      startDate: "2020-01-02",
    });
    seedContributionAccount(db, { personId, jobId, accountType: "401k" });
    seedActiveContributions(db, "30");
    await body(jobId, caller);
  });
}

async function figures(caller: Caller) {
  const pay = await caller.paycheck.computeSummary();
  const { paycheck } = pay.people[0]!;
  const summary = await caller.contribution.computeSummary({});
  const card = summary.people[0]!.accountTypes[0]!;
  return {
    checks: paycheck!.periodsPerYear,
    salary: pay.householdIncome!.salary,
    a401k: paycheck!.preTaxDeductions[0]!.amount,
    takeHome: paycheck!.netPay,
    inSoFar: card.views.ytd.employeeContrib,
    yearEnd: card.views.blended.employeeContrib,
  };
}

describe("jobs.setFirstCheckEarly", () => {
  it("January 1, 2026 paid in December 2025: one check fewer, everywhere", async () => {
    goTo("2026-07-01");
    await robin("2026-01-01", async (id, caller) => {
      const calendar = await figures(caller);
      // 27 checks of $5,000; $24,500 ÷ 27 a check; January 1 to June 18 is 13 checks.
      expect(calendar).toMatchObject({ checks: 27, salary: 135_000 });
      expect(calendar.a401k).toBeCloseTo(907.41, 2);
      expect(calendar.inSoFar).toBeCloseTo(11_796.3, 1);

      await caller.jobs.setFirstCheckEarly({ id, year: 2026, early: true });
      const picked = await figures(caller);
      // 26 checks; $24,500 ÷ 26; 12 checks from January 15.
      expect(picked).toMatchObject({ checks: 26, salary: 130_000 });
      expect(picked.a401k).toBeCloseTo(942.31, 2);
      expect(picked.inSoFar).toBeCloseTo(11_307.69, 1);
      expect(picked.yearEnd).toBeCloseTo(24_500, 1);

      await caller.jobs.setFirstCheckEarly({ id, year: 2026, early: false });
      expect(await figures(caller)).toEqual(calendar);
    });
  });

  it("January 1, 2027 paid on December 31, 2026: one pick moves both years", async () => {
    goTo("2026-07-01");
    await robin("2027-01-01", async (id, caller) => {
      // Fridays from January 2: 26 checks, 13 of them in by July 1.
      const calendar = await figures(caller);
      expect(calendar).toMatchObject({ checks: 26, salary: 130_000 });
      expect(calendar.a401k).toBeCloseTo(942.31, 2);
      expect(calendar.inSoFar).toBeCloseTo(12_250, 1);

      await caller.jobs.setFirstCheckEarly({ id, year: 2027, early: true });
      const picked = await figures(caller);
      expect(picked).toMatchObject({ checks: 27, salary: 135_000 });
      expect(picked.a401k).toBeCloseTo(907.41, 2);
      expect(picked.inSoFar).toBeCloseTo(11_796.3, 1);

      goTo("2027-07-01");
      const next = await figures(caller);
      expect(next).toMatchObject({ checks: 26, salary: 130_000 });
      await caller.jobs.setFirstCheckEarly({ id, year: 2027, early: false });
      expect(await figures(caller)).toMatchObject({
        checks: 27,
        salary: 135_000,
      });
    });
  });

  it("paid on its day moves no figure, and one answer replaces the other", async () => {
    goTo("2026-12-30");
    await robin("2027-01-01", async (id, caller) => {
      const before = await figures(caller);
      const onTime = await caller.jobs.setFirstCheckEarly({
        id,
        year: 2027,
        early: false,
      });
      expect(onTime).toMatchObject({
        firstCheckEarlyYear: null,
        firstCheckOnTimeYear: 2027,
      });
      expect(await figures(caller)).toEqual(before);
      const early = await caller.jobs.setFirstCheckEarly({
        id,
        year: 2027,
        early: true,
      });
      expect(early).toMatchObject({
        firstCheckEarlyYear: 2027,
        firstCheckOnTimeYear: null,
      });
      const back = await caller.jobs.setFirstCheckEarly({
        id,
        year: 2027,
        early: false,
      });
      expect(back).toMatchObject({
        firstCheckEarlyYear: null,
        firstCheckOnTimeYear: 2027,
      });
    });
  });

  it("takes this year or the next, from an admin only", async () => {
    goTo("2026-07-01");
    await robin("2026-01-01", async (id, caller) => {
      for (const year of [2025, 2028])
        await expect(
          caller.jobs.setFirstCheckEarly({ id, year, early: true }),
        ).rejects.toThrow("Only 2026's or 2027's first check can be set.");
      await expect(
        caller.jobs.setFirstCheckEarly({ id: 999, year: 2026, early: true }),
      ).rejects.toThrow(/not found/i);
    });
    const viewer = await createTestCaller(viewerSession);
    try {
      await expect(
        viewer.caller.jobs.setFirstCheckEarly({
          id: 1,
          year: 2026,
          early: true,
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    } finally {
      viewer.cleanup();
    }
  });
});
