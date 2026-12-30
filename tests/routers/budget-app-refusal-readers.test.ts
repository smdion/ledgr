/**
 * The budget-app refusals each sync path raises, worded for its reader. An
 * admin reads the step. A viewer reaches one of them, on the sync plan
 * anyone may ask for, and reads that an admin can take the step.
 */
import "./setup-mocks";
import { vi, describe, it, expect, beforeEach } from "vitest";
import {
  adminSession,
  createTestCallerFor,
  seedSavingsGoal,
  seedSavingsGoalAllocation,
  seedStandardDataset,
  viewerSession,
} from "./setup";
import {
  getActiveBudgetApi,
  getClientForService,
  type BudgetAPIClient,
} from "@/lib/budget-api";
import { serviceError, userMessageFor } from "@/lib/budget-api/errors";
import { goalClient } from "../helpers/goal-client";
import { budgetRouter } from "@/server/routers/budget";
import { savingsRouter } from "@/server/routers/savings";
import { syncRouter } from "@/server/routers/sync";

vi.mock("@/lib/budget-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/budget-api")>();
  return {
    ...actual,
    getActiveBudgetApi: vi.fn().mockResolvedValue("none"),
    cacheGet: vi.fn().mockResolvedValue(null),
    getClientForService: vi.fn().mockResolvedValue(null),
    refreshCategoryCache: vi.fn().mockResolvedValue(undefined),
  };
});

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  savings: savingsRouter,
  sync: syncRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const NO_APP =
  "No budget app is chosen for sync. Choose one in Settings → Integrations.";
const noConnection = (label: string) =>
  `No ${label} connection is set up. Save its credentials in Settings → Integrations first.`;
const gone = (name: string, step: string) =>
  `"${name}" is linked to a category that no longer exists in Actual. ${step} Nothing was changed.`;

/** The refusal `call` raises, read by an admin unless `session` says otherwise. */
async function refusal(
  call: (ctx: Ctx) => Promise<unknown>,
  session = adminSession,
): Promise<{ message: string; userMessage: string | null }> {
  const ctx = await createTestCaller(session);
  try {
    const err = await call(ctx).then(
      () => new Error("not refused"),
      (e: unknown) => e,
    );
    return {
      message: err instanceof Error ? err.message : String(err),
      userMessage: userMessageFor(err),
    };
  } finally {
    ctx.cleanup();
  }
}

/** An Actual client whose goal reads find every linked category gone. */
function orphanedClient() {
  return goalClient(
    vi.fn(),
    serviceError(
      "Actual",
      "An item is linked to a category that no longer exists in Actual.",
      "orphaned-link",
    ),
    // eslint-disable-next-line no-restricted-syntax -- a goal-only client: these pushes call only prepareGoalWrite
  ) as unknown as BudgetAPIClient;
}

beforeEach(() => {
  vi.mocked(getActiveBudgetApi).mockReset().mockResolvedValue("none");
  vi.mocked(getClientForService).mockReset().mockResolvedValue(null);
});

describe("budget-app refusals", () => {
  it.each([
    ["an admin", adminSession, NO_APP],
    [
      "a viewer",
      viewerSession,
      "No budget app is chosen for sync. An admin can choose one in Settings → Integrations.",
    ],
  ])(
    "budget.computeSyncPlan with no budget app, for %s",
    async (_who, session, text) => {
      const r = await refusal(async ({ caller, db }) => {
        seedStandardDataset(db);
        return caller.budget.computeSyncPlan({ direction: "pull" });
      }, session);
      expect(r.message).toBe(text);
    },
  );

  it("budget.syncBudgetFromApi with no budget app", async () => {
    const r = await refusal(async ({ caller, db }) => {
      seedStandardDataset(db);
      return caller.budget.syncBudgetFromApi();
    });
    expect(r.message).toBe(NO_APP);
  });

  it("budget.syncBudgetToApi with no YNAB connection", async () => {
    vi.mocked(getActiveBudgetApi).mockResolvedValue("ynab");
    const r = await refusal(async ({ caller, db }) => {
      seedStandardDataset(db);
      return caller.budget.syncBudgetToApi();
    });
    expect(r.message).toBe(noConnection("YNAB"));
  });

  it("budget.syncBudgetToApi with an item linked to a category Actual no longer has", async () => {
    vi.mocked(getActiveBudgetApi).mockResolvedValue("actual");
    vi.mocked(getClientForService).mockResolvedValue(orphanedClient());
    const r = await refusal(async ({ caller, db }) => {
      const seed = seedStandardDataset(db);
      await caller.budget.linkToApi({
        budgetItemId: seed.itemIds[1]!,
        service: "actual",
        apiCategoryId: "api-cat-gone",
        apiCategoryName: "Cat Gone",
        syncDirection: "push",
      });
      return caller.budget.syncBudgetToApi();
    });
    expect(r.userMessage).toBe(
      gone("Groceries", "Link it again on the Budget page."),
    );
  });

  it("savings.pushContributionsToApi with no Actual connection", async () => {
    vi.mocked(getActiveBudgetApi).mockResolvedValue("actual");
    const r = await refusal(async ({ caller, db }) => {
      seedStandardDataset(db);
      return caller.savings.pushContributionsToApi();
    });
    expect(r.message).toBe(noConnection("Actual Budget"));
  });

  it("savings.pushContributionsToApi with a goal linked to a category Actual no longer has", async () => {
    vi.mocked(getActiveBudgetApi).mockResolvedValue("actual");
    vi.mocked(getClientForService).mockResolvedValue(orphanedClient());
    const r = await refusal(async ({ caller, db }) => {
      const { profileId } = seedStandardDataset(db);
      const goalId = seedSavingsGoal(db, { name: "Roof Fund" });
      seedSavingsGoalAllocation(db, goalId, profileId, {
        monthlyContribution: "100",
      });
      await caller.savings.linkGoalToApi({
        goalId,
        service: "actual",
        apiCategoryId: "cat-gone",
        apiCategoryName: "Roof",
      });
      return caller.savings.pushContributionsToApi();
    });
    expect(r.userMessage).toBe(
      gone("Roof Fund", "Relink it on the Savings page."),
    );
  });

  it.each([
    ["ynab", "YNAB"],
    ["actual", "Actual Budget"],
  ] as const)("sync.syncAll with no %s connection", async (service, label) => {
    const r = await refusal(({ caller }) => caller.sync.syncAll({ service }));
    expect(r.message).toBe(noConnection(label));
  });

  it("budget.syncBudgetFromApi before any sync has cached the month", async () => {
    vi.mocked(getActiveBudgetApi).mockResolvedValue("ynab");
    const r = await refusal(async ({ caller, db }) => {
      seedStandardDataset(db);
      return caller.budget.syncBudgetFromApi();
    });
    expect(r.message).toBe(
      "Ledgr has no copy of this month from YNAB yet. Run Sync first.",
    );
  });

  it("sync.resyncPortfolioPush with no budget app", async () => {
    const r = await refusal(({ caller }) =>
      caller.sync.resyncPortfolioPush({ snapshotId: 1 }),
    );
    expect(r.message).toBe(NO_APP);
  });
});
