/**
 * The budget totals ask for the active column by name, so picking another
 * column on the Budget page asks again instead of showing the last answer.
 */
import { beforeEach, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { useBudgetProfileTotals } from "@/lib/hooks/use-budget-profile-totals";
import { queryCalls, resetTrpcMock, setQuery } from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
});

const activeColumn = (value: number) =>
  setQuery("settings.appSettings.list", [
    { key: SK_BUDGET_ACTIVE_COLUMN, value },
  ]);

it("asks for the totals at the active column, and again when it changes", () => {
  activeColumn(1);
  const { rerender } = renderHook(() => useBudgetProfileTotals());
  const lastAsked = () => queryCalls("budget.computeProfileTotals").at(-1);
  expect(lastAsked()).toEqual({ selectedColumn: 1 });
  activeColumn(2);
  rerender();
  expect(lastAsked()).toEqual({ selectedColumn: 2 });
});
