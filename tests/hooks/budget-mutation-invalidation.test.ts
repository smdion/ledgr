/**
 * The budget page's mutation hooks: which procedure each mutation calls, that it refreshes every
 * query when it settles (the plan's spending, pay and net worth read the budget), and the sync
 * toasts.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import type { MutableRefObject } from "react";
import { renderHookWithApp } from "../helpers/render-with-app";
import {
  resetTrpcMock,
  mutationCalls,
  setMutationResult,
  setQuery,
  utilsCalledPaths,
  type MutationPath,
} from "../components/trpc-mock";

const { toastSuccess } = vi.hoisted(() => ({ toastSuccess: vi.fn() }));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-toast", () => ({
  toast: {
    success: toastSuccess,
    error: vi.fn(),
    info: vi.fn(),
    undo: vi.fn(),
  },
}));

import { useBudgetItemMutations } from "@/components/budget/use-budget-item-mutations";
import { useBudgetProfileMutations } from "@/components/budget/use-budget-profile-mutations";
import { useBudgetColumnMutations } from "@/components/budget/use-budget-column-mutations";
import { useBudgetSyncMutations } from "@/components/budget/use-budget-sync-mutations";

/** A mutation key and the procedure it calls. */
type Row = [key: string, path: MutationPath];

const ITEM: Row[] = [
  ["updateCell", "budget.updateItemAmount"],
  ["deleteItem", "budget.deleteItem"],
  ["updateItemEssential", "budget.updateItemEssential"],
  ["updateCategoryEssential", "budget.updateCategoryEssential"],
  ["updateBatch", "budget.updateItemAmounts"],
  ["moveItem", "budget.moveItem"],
  ["reorderItem", "budget.reorderItem"],
  ["reorderCategory", "budget.reorderCategory"],
  ["updateItemsCountsAs", "budget.updateItemsCountsAs"],
  ["createItem", "budget.createItem"],
  ["convertToGoal", "savings.convertBudgetItemToGoal"],
];
const PROFILE: Row[] = [
  ["setActiveProfile", "budget.setActiveProfile"],
  ["createProfile", "budget.createProfile"],
  ["deleteProfile", "budget.deleteProfile"],
  ["renameProfile", "budget.renameProfile"],
  ["duplicateProfile", "budget.duplicateProfile"],
];
const COLUMN: Row[] = [
  ["addColumn", "budget.addColumn"],
  ["removeColumn", "budget.removeColumn"],
  ["renameColumn", "budget.renameColumn"],
  ["updateColumnMonths", "budget.updateColumnMonths"],
];
const SYNC: Row[] = [
  ["syncFromApi", "budget.syncBudgetFromApi"],
  ["syncToApi", "budget.syncBudgetToApi"],
];

const selectedColumnRef: MutableRefObject<number> = { current: 0 };
const HOOKS: [name: string, hook: () => object, rows: Row[]][] = [
  ["item", () => useBudgetItemMutations({ selectedColumnRef }), ITEM],
  ["profile", useBudgetProfileMutations, PROFILE],
  ["column", useBudgetColumnMutations, COLUMN],
  ["sync", useBudgetSyncMutations, SYNC],
];

beforeEach(() => {
  vi.clearAllMocks();
  resetTrpcMock();
  setMutationResult("budget.syncBudgetFromApi", { updated: 3 });
  setMutationResult("budget.syncBudgetToApi", {
    pushed: 2,
    service: "actual",
    skippedUnsupported: 1,
    skipped: {},
  });
});

async function settle() {
  // The optimistic mutations await cancel() before they fire.
  for (let i = 0; i < 4; i++) await Promise.resolve();
}

describe("budget mutation hooks", () => {
  for (const [name, hook, rows] of HOOKS) {
    it(`the ${name} hook returns exactly these mutations`, () => {
      const { result } = renderHookWithApp(hook, { role: "admin" });
      expect(Object.keys(result.current).sort()).toEqual(
        rows.map(([key]) => key).sort(),
      );
    });

    for (const [key, path] of rows) {
      it(`${name}.${key} calls ${path} and refreshes every query`, async () => {
        const { result } = renderHookWithApp(hook, { role: "admin" });
        const mutation = (result.current as Record<string, unknown>)[key] as {
          mutate: (input: never) => void;
        };
        await act(async () => {
          mutation.mutate({ id: 1, colIndex: 0, amount: 5 } as never);
          await settle();
        });
        expect(mutationCalls(path)).toHaveLength(1);
        expect(
          utilsCalledPaths().filter((p) => p.endsWith("invalidate")),
        ).toEqual(["invalidate"]);
      });
    }
  }
});

describe("budget sync toasts", () => {
  it("a pull names the active budget service", async () => {
    setQuery("sync.getActiveBudgetApi", "ynab");
    const { result } = renderHookWithApp(() => useBudgetSyncMutations(), {
      role: "admin",
    });
    await act(async () => {
      result.current.syncFromApi.mutate({});
      await settle();
    });
    expect(toastSuccess.mock.calls).toEqual([["Pulled 3 items from YNAB"]]);
  });

  it("a push to Actual says it lands as a goal template", async () => {
    const { result } = renderHookWithApp(() => useBudgetSyncMutations(), {
      role: "admin",
    });
    await act(async () => {
      result.current.syncToApi.mutate({});
      await settle();
    });
    expect(toastSuccess.mock.calls).toEqual([
      [
        'Pushed 2 items to Actual Budget (1 skipped — check Actual Budget) as a goal template — open Actual Budget and run "Apply Budget Template" to assign it to a month\'s budget.',
      ],
    ]);
  });
});
