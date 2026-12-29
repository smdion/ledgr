/**
 * The household's tax is worked out for one or two adults on one return. Two earners at $95,000
 * and $70,000 who aren't married get no figure and the reason; as a married couple they get their
 * tax, whatever spouse link an older version stored.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { createTestCallerFor, seedJob, seedPerson } from "./setup";
import { paycheckRouter } from "@/server/routers/paycheck";
import { settingsRouter } from "@/server/routers/settings";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  settings: settingsRouter,
});

describe("paycheck: a household that doesn't fit on one return", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let first: number;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-08-14T12:00:00"));
    ctx = await createTestCaller();
    for (const [name, salary] of [
      ["Example First", "95000"],
      ["Example Second", "70000"],
    ] as const) {
      const id = await seedPerson(ctx.db, name, "1986-06-15");
      first ??= id;
      seedJob(ctx.db, id, {
        employerName: "Example Co",
        annualSalary: salary,
        payPeriod: "biweekly",
        payWeek: "even",
        startDate: "2020-01-01",
        w4FilingStatus: "Single",
      });
    }
  });
  afterAll(() => {
    ctx.cleanup();
    vi.useRealTimers();
  });

  const taxFiling = async (value: "Single" | "HOH" | "MFJ" | null) => {
    await ctx.caller.settings.appSettings.upsert({
      key: "tax_filing_status",
      value,
    });
    const { householdTax, returnNotCovered } =
      await ctx.caller.paycheck.computeSummary({ taxYearOverride: 2026 });
    return { tax: householdTax?.federalTax ?? null, returnNotCovered };
  };

  it("no filing status set: no tax, and why", async () => {
    expect(await taxFiling(null)).toEqual({
      tax: null,
      returnNotCovered: "noFilingStatus",
    });
  });

  it("two earners on a one-person status: no tax, and why", async () => {
    for (const status of ["Single", "HOH"] as const)
      expect(await taxFiling(status)).toEqual({
        tax: null,
        returnNotCovered: "twoReturns",
      });
  });

  it("the same two married: 18,640, with or without a stored spouse link", async () => {
    // 2026 MFJ: 165,000 − 32,200 = 132,800. Rev. Proc. 2025-32 Table 1: 10% × 24,800 = 2,480
    // + 12% × 76,000 = 9,120 + 22% × 32,000 = 7,040 → 18,640.
    const married = { tax: 18_640, returnNotCovered: null };
    expect(await taxFiling("MFJ")).toEqual(married);
    ctx.db
      .update(schema.people)
      .set({ spousePersonId: first })
      .where(eq(schema.people.id, first + 1))
      .run();
    expect(await taxFiling("MFJ")).toEqual(married);
  });

  it("a child or a parent without pay changes nothing; a parent with pay, no tax and why", async () => {
    const third = await seedPerson(ctx.db, "Example Third", "2012-03-01");
    expect(await taxFiling("MFJ")).toEqual({
      tax: 18_640,
      returnNotCovered: null,
    });
    // A parent of 71 isn't on the couple's return, so it takes no 65+ amount for them.
    for (const dateOfBirth of ["2008-03-01", "1955-03-01"]) {
      ctx.db
        .update(schema.people)
        .set({ dateOfBirth })
        .where(eq(schema.people.id, third))
        .run();
      const { householdTax, thirdAdultLeftOut } =
        await ctx.caller.paycheck.computeSummary({ taxYearOverride: 2026 });
      expect(householdTax?.federalTax).toBe(18_640);
      expect(thirdAdultLeftOut).toBe(true);
    }
    seedJob(ctx.db, third, {
      employerName: "Example Co",
      annualSalary: "20000",
      payPeriod: "biweekly",
      payWeek: "even",
      startDate: "2020-01-01",
      w4FilingStatus: "Single",
    });
    expect(await taxFiling("MFJ")).toEqual({
      tax: null,
      returnNotCovered: "thirdAdultWithPay",
    });
  });
});
