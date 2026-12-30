/**
 * The paycheck counts its checks on the as-of's local calendar day (the
 * household's day), not on the UTC day of the request's instant. Near
 * midnight the two differ: behind UTC the evening is already tomorrow in
 * UTC, ahead of UTC the morning is still yesterday. Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createTestCallerFor, seedJob, seedPerson } from "./setup";
import { paycheckRouter } from "@/server/routers/paycheck";
import { requireJobNetPay } from "../helpers/require-job-net-pay";
import { computeJobNetPayPerCheck } from "@/server/services/paycheck/job-net-pay";

const createTestCaller = createTestCallerFor({ paycheck: paycheckRouter });

// Biweekly from Fri 2026-01-09: Fri 2026-08-07 is the year's 16th payday.
const BIWEEKLY_ANCHOR = "2026-01-09";
// Biweekly from Fri 2026-01-02: 26 paydays in 2026, 27 in 2027.
const PAYDAYS_ANCHOR = "2026-01-02";

describe("paycheck: the as-of is the household's calendar day", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let paydaysJobId = 0;
  const savedTz = process.env.TZ;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-07T12:00:00Z"));
    ctx = await createTestCaller();
    const alex = await seedPerson(ctx.db, "Alex Example", "1985-06-10");
    seedJob(ctx.db, alex, {
      employerName: "Biweekly Co",
      annualSalary: "78000",
      payPeriod: "biweekly",
      payWeek: "even",
      anchorPayDate: BIWEEKLY_ANCHOR,
      startDate: "2019-04-01",
    });
    const sam = await seedPerson(ctx.db, "Sam Example", "1987-03-20");
    seedJob(ctx.db, sam, {
      employerName: "Monthly Co",
      annualSalary: "60000",
      payPeriod: "monthly",
      startDate: "2020-01-01",
    });
    const jo = await seedPerson(ctx.db, "Jo Example", "1990-09-15");
    paydaysJobId = seedJob(ctx.db, jo, {
      employerName: "Paydays Co",
      annualSalary: "52000",
      payPeriod: "biweekly",
      payWeek: "odd",
      salaryDivisor: "paydays",
      anchorPayDate: PAYDAYS_ANCHOR,
      startDate: "2018-02-01",
    });
  });
  afterAll(() => {
    process.env.TZ = savedTz;
    ctx.cleanup();
    vi.useRealTimers();
  });

  /** The summary in `tz` with the clock at `instant`, by person. */
  const summaryAt = async (tz: string, instant: string) => {
    process.env.TZ = tz;
    vi.setSystemTime(new Date(instant));
    const s = await ctx.caller.paycheck.computeSummary();
    return new Map(s.people.map((p) => [p.person.name, p.paycheck!]));
  };

  it("behind UTC, the evening before a payday hasn't paid it (Chicago)", async () => {
    // 20:00 CDT on Aug 6 is 01:00 UTC on Aug 7, the payday.
    const alex = (
      await summaryAt("America/Chicago", "2026-08-06T20:00:00-05:00")
    ).get("Alex Example")!;
    expect(alex.periodsElapsedYtd).toBe(15);
    expect(alex.nextPayDate).toBe("2026-08-07");
  });

  it("ahead of UTC, the morning of a payday has paid it (Tokyo)", async () => {
    // 08:00 JST on Aug 7 is 23:00 UTC on Aug 6.
    const alex = (
      await summaryAt("Asia/Tokyo", "2026-08-07T08:00:00+09:00")
    ).get("Alex Example")!;
    expect(alex.periodsElapsedYtd).toBe(16);
    expect(alex.nextPayDate).toBe("2026-08-21");
  });

  it("the evening of Dec 31 stays in its year behind UTC (Chicago)", async () => {
    // 20:00 CST on Dec 31 is 02:00 UTC on Jan 1 of the next year.
    const chicago = "America/Chicago";
    const evening = await summaryAt(chicago, "2026-12-31T20:00:00-06:00");
    const noon = await summaryAt(chicago, "2026-12-31T12:00:00-06:00");
    const sam = evening.get("Sam Example")!;
    expect(sam.periodsElapsedYtd).toBe(12);
    expect(sam.nextPayDate).toBe("2027-01-01");
    // A salary split over the year's paydays: 2026's 26, not 2027's 27.
    const jo = evening.get("Jo Example")!;
    expect(jo.periodsPerYear).toBe(26);
    expect(jo.gross).toBeCloseTo(2000, 2);
    for (const name of ["Alex Example", "Sam Example", "Jo Example"]) {
      const [e, n] = [evening.get(name)!, noon.get(name)!];
      expect([e.periodsElapsedYtd, e.nextPayDate, e.gross]).toEqual([
        n.periodsElapsedYtd,
        n.nextPayDate,
        n.gross,
      ]);
    }
  });

  it("a job's stored net pay per check reads the same day (Chicago, Dec 31 evening)", async () => {
    process.env.TZ = "America/Chicago";
    const at = async (instant: string) =>
      requireJobNetPay(
        await computeJobNetPayPerCheck(
          ctx.rawDb,
          paydaysJobId,
          new Date(instant),
        ),
      );
    const evening = await at("2026-12-31T20:00:00-06:00");
    const noon = await at("2026-12-31T12:00:00-06:00");
    expect(evening.netPayPerCheck).toBe(noon.netPayPerCheck);
  });
});
