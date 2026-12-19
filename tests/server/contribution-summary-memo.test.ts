/**
 * The contribution summary and the high-income line through `scope.share`: a page's summary,
 * line and savings rate reading fired as one batch build each once and get what each gets
 * alone, and the paycheck reading shares the same summary; calls without a memo build their own.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createCallerFactory } from "@/server/trpc";
import { createReadMemo } from "@/server/data/request-scope";
import { computeContributionSummary } from "@/server/services/contributions/summary";
import { defaultHighIncomeLine } from "@/lib/pure/paycheck/high-income-line";
import { appRouter } from "@/server/routers";
import { adminSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold, type Caller } from "../baseline/seed";
import { REVIEWED_HOUSEHOLDS } from "../baseline/households-reviewed";
import { BASELINE_NOW } from "../baseline/router-suite";

vi.mock("@/server/services/contributions/summary", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/server/services/contributions/summary")
    >();
  return {
    ...actual,
    computeContributionSummary: vi.fn(actual.computeContributionSummary),
  };
});
vi.mock("@/lib/pure/paycheck/high-income-line", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("@/lib/pure/paycheck/high-income-line")
    >();
  return {
    ...actual,
    defaultHighIncomeLine: vi.fn(actual.defaultHighIncomeLine),
  };
});

const builds = () => ({
  summary: vi.mocked(computeContributionSummary).mock.calls.length,
  line: vi.mocked(defaultHighIncomeLine).mock.calls.length,
});

/** The Contributions page's batch: summary, line and reading on the same input. */
const page = (caller: Caller) =>
  Promise.all([
    caller.contribution.computeSummary({}),
    caller.contribution.computeHighIncomeLine(),
    caller.projection.readings.getSavingsRate({}),
  ]).then((r) => JSON.parse(JSON.stringify(r)));

describe("one summary and one high-income line per request", () => {
  const household = REVIEWED_HOUSEHOLDS.find((h) => h.key === "ws-h3")!;
  let harness: Awaited<ReturnType<typeof createTestCaller>>;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
    harness = await createTestCaller();
    await seedHousehold(harness.caller, household);
  }, 120_000);

  afterAll(() => {
    harness.cleanup();
    vi.useRealTimers();
  });

  it("a batch builds each once and equals the calls alone", async () => {
    const before = builds();
    const alone = await page(harness.caller);
    const unshared = builds();
    expect(unshared.summary - before.summary).toBe(2);
    expect(unshared.line - before.line).toBe(2);

    const batch: Caller = createCallerFactory(appRouter)({
      db: harness.rawDb,
      session: adminSession,
      source: { kind: "household" },
      reads: createReadMemo({ freeze: true }),
    });
    expect(await page(batch)).toEqual(alone);
    expect(builds().summary - unshared.summary).toBe(1);
    expect(builds().line - unshared.line).toBe(1);
  }, 120_000);

  it("the paycheck and savings rate readings share one summary", async () => {
    const batch: Caller = createCallerFactory(appRouter)({
      db: harness.rawDb,
      session: adminSession,
      source: { kind: "household" },
      reads: createReadMemo({ freeze: true }),
    });
    const before = builds();
    const [paycheck] = await Promise.all([
      batch.projection.readings.getPaycheck(),
      batch.projection.readings.getSavingsRate({}),
    ]);
    expect(builds().summary - before.summary).toBe(1);
    expect(JSON.parse(JSON.stringify(paycheck))).toEqual(
      JSON.parse(
        JSON.stringify(await harness.caller.projection.readings.getPaycheck()),
      ),
    );
  }, 120_000);
});
