/**
 * The Paycheck page's household return follows who files a one-person return: on a Head of
 * household return, a parent 65+ chosen as the filer takes the 65+ amounts; unset, the primary
 * person files and the parent's age adds nothing.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  createTestCallerFor,
  seedAppSetting,
  seedJob,
  seedPerson,
} from "./setup";
import { paycheckRouter } from "@/server/routers/paycheck";
import { peopleProcedures } from "@/server/routers/people";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
  ...peopleProcedures,
});

describe("paycheck: the household return's filer", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  let parent: number;

  beforeAll(async () => {
    ctx = await createTestCaller();
    const earner = await seedPerson(ctx.db, "Example Earner", "1985-06-15");
    parent = await seedPerson(ctx.db, "Example Parent", "1950-03-01");
    ctx.db
      .update(schema.people)
      .set({ isPrimaryUser: true })
      .where(eq(schema.people.id, earner))
      .run();
    seedJob(ctx.db, earner, {
      employerName: "Example Co",
      annualSalary: "90000",
      payPeriod: "biweekly",
      payWeek: "even",
      startDate: "2020-01-01",
      w4FilingStatus: "HOH",
    });
    seedAppSetting(ctx.db, SK_TAX_FILING_STATUS, "HOH");
  });
  afterAll(() => ctx.cleanup());

  it("unset: the primary person files; the parent 65+ lowers the tax once chosen", async () => {
    const primaryFiles = (await ctx.caller.paycheck.computeSummary())
      .householdTax;
    await ctx.caller.people.setReturnFiler({ personId: parent });
    const parentFiles = (await ctx.caller.paycheck.computeSummary())
      .householdTax;
    expect(primaryFiles?.federalTax).toBeGreaterThan(0);
    expect(parentFiles?.federalTax).toBeLessThan(primaryFiles!.federalTax);
  });
});
