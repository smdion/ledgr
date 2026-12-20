/**
 * The paycheck summary through `scope.share`: a page's paycheck summary and budget fired as one
 * batch build it once and get what each gets alone; another tax year or a What-If builds its own.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCallerFactory } from "@/server/trpc";
import { createReadMemo } from "@/server/data/request-scope";
import { computePaycheckSummary } from "@/server/services/paycheck/summary";
import { appRouter } from "@/server/routers";
import { adminSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold, type Caller, type SeededIds } from "../baseline/seed";
import { REVIEWED_HOUSEHOLDS } from "../baseline/households-reviewed";
import { BASELINE_NOW } from "../baseline/router-suite";

vi.mock("@/server/services/paycheck/summary", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/services/paycheck/summary")>();
  return {
    ...actual,
    computePaycheckSummary: vi.fn(actual.computePaycheckSummary),
  };
});

const builds = () => vi.mocked(computePaycheckSummary).mock.calls.length;

describe("one paycheck summary per request", () => {
  const household = REVIEWED_HOUSEHOLDS.find((h) => h.key === "ws-h3")!;
  let harness: Awaited<ReturnType<typeof createTestCaller>>;
  let ids: SeededIds;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
    harness = await createTestCaller();
    ids = await seedHousehold(harness.caller, household);
  }, 120_000);

  afterAll(() => {
    harness.cleanup();
    vi.useRealTimers();
  });

  const batchCaller = (): Caller =>
    createCallerFactory(appRouter)({
      db: harness.rawDb,
      session: adminSession,
      source: { kind: "household" },
      reads: createReadMemo({ freeze: true }),
    });

  /** The active profiles' ids, as every page sends them. */
  const active = () => ({
    contributionProfileId: ids.contributionProfile,
    salaryProfileId: ids.salaryProfile,
  });

  /** The Dashboard's two calls: the paycheck summary on the active ids, and the budget. */
  const page = (caller: Caller) =>
    Promise.all([
      caller.paycheck.computeSummary(active()),
      caller.budget.computeActiveSummary(),
    ]).then((r) => JSON.parse(JSON.stringify(r)));

  it("a batch builds it once and equals the calls alone", async () => {
    const before = builds();
    const alone = await page(harness.caller);
    const unshared = builds();
    expect(unshared - before).toBe(2);
    expect(await page(batchCaller())).toEqual(alone);
    expect(builds() - unshared).toBe(1);
  }, 120_000);

  it("another tax year or a What-If builds its own", async () => {
    const before = builds();
    const batch = batchCaller();
    await Promise.all([
      batch.paycheck.computeSummary(active()),
      batch.paycheck.computeSummary({ ...active(), taxYearOverride: 2025 }),
      batch.paycheck.computeSummary({
        ...active(),
        sandboxDeductionEdits: [{ id: 1, amountPerPeriod: 10 }],
      }),
    ]);
    expect(builds() - before).toBe(3);
  }, 120_000);
});
