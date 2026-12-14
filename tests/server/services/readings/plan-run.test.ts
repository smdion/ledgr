/**
 * planRuns shares its runs through the request scope only for calls on the scope's own db. A
 * call on another db (a transaction) runs its own, as prepareProjectionRun's does.
 */
import "../../../helpers/setup-mocks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createReadMemo,
  createRequestScope,
} from "@/server/data/request-scope";
import { prepareProjectionRun } from "@/server/services/projection/projection-run";
import { planRuns } from "@/server/services/readings/plan-run";

vi.mock(
  import("@/server/services/projection/projection-run"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    prepareProjectionRun: vi.fn(
      async () => ({ data: {}, payload: null }) as never,
    ),
  }),
);
vi.mock(
  import("@/server/services/profiles/active-profile-notes"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    snapshotPickRunNotes: () => [],
  }),
);
vi.mock(
  import("@/server/services/readings/simulation-cache"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    peekPortfolioRun: async () =>
      ({ result: null, simulationInputs: null }) as never,
    runStateOf: () => ({ status: "notRun" as const }),
  }),
);

const input = { numTrials: 100, taxMode: "simple" } as never;
const loads = () => vi.mocked(prepareProjectionRun).mock.calls.length;

describe("planRuns' shared runs", () => {
  const scopeDb = { name: "the request's db" };
  const scope = createRequestScope(
    scopeDb as never,
    new Date(2026, 0, 15),
    null,
    createReadMemo(),
  );
  beforeEach(() => vi.mocked(prepareProjectionRun).mockClear());

  it("calls on the scope's db share one run", async () => {
    const ctx = { db: scopeDb as never, scope };
    await planRuns(ctx, input);
    await planRuns(ctx, input);
    expect(loads()).toBe(1);
  });

  it("a call on another db runs its own each time", async () => {
    const ctx = { db: { name: "a transaction" } as never, scope };
    await planRuns(ctx, input);
    await planRuns(ctx, input);
    expect(loads()).toBe(2);
  });
});
