/**
 * savings.extraPaycheckRouting.saveGrowth on a real database: the growth
 * a save stores, what it keeps and the job it leaves alone.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import { savingsRouter } from "@/server/routers/savings";
import {
  createTestCallerFor,
  seedJob,
  seedSavingsGoal,
  seedStandardDataset,
} from "./setup";

const createTestCaller = createTestCallerFor({ savings: savingsRouter });

describe("savings.extraPaycheckRouting.saveGrowth", () => {
  let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let goalId: number;
  let personId: number;

  beforeAll(async () => {
    const harness = await createTestCaller();
    caller = harness.caller;
    db = harness.db;
    cleanup = harness.cleanup;
    personId = seedStandardDataset(db).personId;
    goalId = seedSavingsGoal(db, { name: "Vacation" });
  });

  afterAll(() => cleanup());

  const routingOf = async (jobId: number) =>
    (await caller.savings.extraPaycheckRouting.list()).find(
      (j) => j.id === jobId,
    )?.extraPaycheckRouting ?? null;

  const rules = () => [
    { from: "2025-01", to: null, splits: [{ goalId, pct: 100 }] },
  ];

  it("stores each year's growth and keeps the job's rules", async () => {
    const jobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-03",
    });
    await caller.savings.extraPaycheckRouting.save({ jobId, rules: rules() });
    const before = await routingOf(jobId);

    const yearlyGrowth = {
      "2026": { type: "pct" as const, value: 5 },
      "2027": { type: "dollar" as const, value: 250 },
    };
    await expect(
      caller.savings.extraPaycheckRouting.saveGrowth({ jobId, yearlyGrowth }),
    ).resolves.toEqual({ ok: true });

    const after = await routingOf(jobId);
    expect(after?.yearlyGrowth).toEqual(yearlyGrowth);
    expect(after?.rules).toEqual(before?.rules);
    expect(after?.baseNetPayPerCheck).toBe(before?.baseNetPayPerCheck);
  });

  it("replaces the stored growth rather than merging it", async () => {
    const jobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-10",
    });
    await caller.savings.extraPaycheckRouting.save({ jobId, rules: rules() });
    await caller.savings.extraPaycheckRouting.saveGrowth({
      jobId,
      yearlyGrowth: { "2026": { type: "pct", value: 3 } },
    });
    await caller.savings.extraPaycheckRouting.saveGrowth({
      jobId,
      yearlyGrowth: { "2027": { type: "pct", value: 4 } },
    });
    expect((await routingOf(jobId))?.yearlyGrowth).toEqual({
      "2027": { type: "pct", value: 4 },
    });
  });

  it("writes nothing for a job with no routing", async () => {
    const jobId = seedJob(db, personId, {
      payPeriod: "biweekly",
      anchorPayDate: "2025-01-17",
    });
    await caller.savings.extraPaycheckRouting.saveGrowth({
      jobId,
      yearlyGrowth: { "2026": { type: "pct", value: 5 } },
    });
    expect(await routingOf(jobId)).toBeNull();
  });
});
