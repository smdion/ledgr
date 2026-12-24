/**
 * Both extra-paycheck materializers around a job change: each job's planned
 * extra paychecks fall only inside its own days. Made-up household and amounts.
 */
import "../../../helpers/setup-mocks";
import { describe, it, expect, vi, afterEach } from "vitest";
import { asc } from "drizzle-orm";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import { createTestDb, type TestDbContext } from "../../../helpers/db-harness";
import { materializeExtraPaycheckSavings } from "@/server/services/budget/extra-paycheck-materializer";
import { materializeBudgetIncomeAdjustments } from "@/server/services/budget/budget-income-materializer";
import { SK_ACTIVE_SALARY_PROFILE_ID } from "@/lib/constants/settings-keys";

const LEAVING = 1;
const NEXT = 2;

function seed(ctx: TestDbContext): void {
  const s = ctx.schema;
  ctx.db
    .insert(s.people)
    .values({
      id: 1,
      name: "Alex",
      dateOfBirth: "1988-03-04",
      isPrimaryUser: true,
    })
    .run();
  ctx.db
    .insert(s.savingsGoals)
    .values({ id: 1, name: "Travel", isActive: true })
    .run();
  ctx.db
    .insert(s.jobs)
    .values([
      // Paid from Jan 2, 2026: three checks in January and July (3, 17, 31).
      {
        id: LEAVING,
        personId: 1,
        employerName: "Old Works",
        startDate: "2020-01-01",
        endDate: "2026-08-15",
      },
      // Paid from Jan 9, 2026: three checks in May and October (2, 16, 30).
      {
        id: NEXT,
        personId: 1,
        employerName: "New Works",
        startDate: "2026-08-17",
      },
    ])
    .run();
  const entry = (anchorPayDate: string) => ({
    ...BLANK_SALARY_ENTRY,
    salary: 90000,
    anchorPayDate,
  });
  const salaries = {
    [LEAVING]: {
      ...entry("2026-01-02"),
      extraPaycheckRouting: {
        rules: [
          { from: "2026-01", to: null, splits: [{ goalId: 1, pct: 100 }] },
        ],
        baseNetPayPerCheck: 1000,
      },
    },
    [NEXT]: {
      ...entry("2026-01-09"),
      extraPaycheckRouting: { rules: [], baseNetPayPerCheck: 2000 },
    },
  };
  const [profile] = ctx.db
    .insert(s.salaryProfiles)
    .values({ name: "Household", salaries })
    .returning()
    .all();
  ctx.db
    .insert(s.appSettings)
    .values({ key: SK_ACTIVE_SALARY_PROFILE_ID, value: profile!.id })
    .onConflictDoUpdate({
      target: s.appSettings.key,
      set: { value: profile!.id },
    })
    .run();
}

describe("extra-paycheck materializers around a job change", () => {
  let ctx: TestDbContext | undefined;

  afterEach(() => {
    ctx?.cleanup();
    ctx = undefined;
    vi.useRealTimers();
  });

  it("plans each job's extra paychecks only from its start through its last day", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-15T12:00:00Z"));
    ctx = await createTestDb();
    seed(ctx);
    await materializeExtraPaycheckSavings(ctx.db as never, new Date());
    await materializeBudgetIncomeAdjustments(ctx.db as never, new Date());
    const s = ctx.schema;

    const savings = ctx.db
      .select()
      .from(s.savingsPlannedTransactions)
      .orderBy(asc(s.savingsPlannedTransactions.transactionDate))
      .all();
    // July 2026 only: no planned extra paycheck after the last day.
    expect(savings.map((r) => [r.transactionDate, r.amount])).toEqual([
      ["2026-07-01", "1000"],
    ]);

    const budget = ctx.db
      .select()
      .from(s.budgetIncomeAdjustments)
      .orderBy(asc(s.budgetIncomeAdjustments.monthDate))
      .all();
    // May 2026 is before the next job starts: October is its first.
    expect(budget[0]).toMatchObject({ jobId: NEXT, monthDate: "2026-10-01" });
    expect(budget.every((r) => r.jobId === NEXT)).toBe(true);
  });
});
