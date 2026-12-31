/**
 * A hand-edited withholding table changes withholding only: the year's tax
 * reads the rate table. A negative rate (a hand edit, or a newer Ledgr's
 * table) reads as 0% in the paycheck and in job net pay, never a negative
 * tax; the paycheck page names it and the stored rows are kept as they are.
 * Invented household only.
 */
import "./setup-mocks";
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  adminSession,
  createTestCallerFor,
  seedJob,
  seedPerson,
} from "./setup";
import { requireJobNetPay } from "../helpers/require-job-net-pay";
import { computeJobNetPayPerCheck } from "@/server/services/paycheck/job-net-pay";
import { paycheckRouter } from "@/server/routers/paycheck";

const createTestCaller = createTestCallerFor({
  paycheck: paycheckRouter,
});

const AS_OF = new Date("2026-03-07T12:00:00");

/** The paycheck summary and job net pay with every standard table's second
 *  bracket rate stored as `rate`, and that bracket's stored rates after. */
async function withSecondRate(rate: number) {
  const ctx = await createTestCaller(adminSession);
  try {
    const personId = await seedPerson(ctx.db, "Rate Reader", "1985-06-15");
    const jobId = seedJob(ctx.db, personId, {
      annualSalary: "150000",
      payPeriod: "biweekly",
      w4FilingStatus: "Single",
    });
    ctx.db
      .insert(sqliteSchema.appSettings)
      .values({ key: "tax_filing_status", value: "Single" })
      .run();
    const rows = ctx.db.select().from(sqliteSchema.taxBrackets).all();
    for (const row of rows.filter((r) => !r.w4Checkbox))
      ctx.db
        .update(sqliteSchema.taxBrackets)
        .set({
          brackets: row.brackets.map((b, i) => (i === 1 ? { ...b, rate } : b)),
        })
        .where(eq(sqliteSchema.taxBrackets.id, row.id))
        .run();
    const summary = await ctx.caller.paycheck.computeSummary();
    const netPay = requireJobNetPay(
      await computeJobNetPayPerCheck(ctx.rawDb, jobId, AS_OF),
    );
    const storedRates = ctx.db
      .select()
      .from(sqliteSchema.taxBrackets)
      .all()
      .filter((r) => !r.w4Checkbox)
      .map((r) => r.brackets[1]!.rate);
    return { summary, netPay, storedRates };
  } finally {
    ctx.cleanup();
  }
}

describe("a hand-edited withholding table", () => {
  it("changes the paycheck's withholding and leaves the year's tax alone", async () => {
    const [shipped, edited] = [
      await withSecondRate(0.1),
      await withSecondRate(0.3),
    ];
    expect(edited.netPay.netPayPerCheck).toBeLessThan(
      shipped.netPay.netPayPerCheck,
    );
    const taxOf = (r: typeof shipped) => {
      const tax = r.summary.householdTax!;
      return [tax.taxableIncome, tax.federalTax, tax.marginalRate];
    };
    // 150,000 less the 2026 single deduction, 16,100. Rev. Proc. 2025-32: 17,966 + 24% of
    // 133,900 - 105,700.
    expect(taxOf(shipped)).toEqual([133_900, 24_734, 0.24]);
    expect(taxOf(edited)).toEqual(taxOf(shipped));
  });
});

describe("a negative stored withholding rate", () => {
  it("reads as 0% in the paycheck and job net pay, named on the page, kept stored", async () => {
    const zero = await withSecondRate(0);
    const negative = await withSecondRate(-0.1);

    const { unknownTypeNotes: notes, ...figures } = negative.summary;
    const { unknownTypeNotes: zeroNotes, ...zeroFigures } = zero.summary;
    expect(figures).toEqual(zeroFigures);
    expect(zeroNotes).toEqual([]);
    // Only the table the paycheck reads is named, not every table of the year.
    expect(notes).toEqual([
      "The Single withholding table (Tax Brackets) has a negative rate, read as 0%. An admin can fix it in Settings → Reference Data.",
    ]);

    expect(negative.netPay.netPayPerCheck).toBe(zero.netPay.netPayPerCheck);
    // job net pay has no page to name it on; its stored-figure gate
    // (leftOut) stays for unknown types and unreadable entries only.
    expect(negative.netPay.leftOut).toEqual([]);

    expect(negative.storedRates.every((r) => r === -0.1)).toBe(true);
  });
});
