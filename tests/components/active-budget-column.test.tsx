/**
 * The active budget column: picking one refreshes the projection once it is saved, and the
 * Profiles page reads a budget with fewer columns at its last one.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
  settleMutation,
  utilsCalls,
} from "./trpc-mock";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const viewer = vi.hoisted(() => ({
  user: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => viewer.user,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams({ tab: "savings" }),
  usePathname: () => "/budget",
}));
vi.mock("@/lib/hooks/use-toast", () => ({ toast: { error: vi.fn() } }));
// The budget's table, stood in by the one control under test.
vi.mock("@/app/(dashboard)/budget/budget-detail-panel", () => ({
  BudgetDetailPanel: (p: { setActiveColumn?: (column: number) => void }) =>
    p.setActiveColumn && (
      <button onClick={() => p.setActiveColumn?.(1)}>Usual</button>
    ),
}));
// The profile list, stood in by a switch to the second profile.
vi.mock("@/components/budget/budget-profile-list", () => ({
  BudgetProfileList: (p: { onSelectProfile: (id: number) => void }) => (
    <button onClick={() => p.onSelectProfile(2)}>View Other</button>
  ),
}));

import { BudgetContent } from "@/app/(dashboard)/budget/budget-content";
import { ProfilesContent } from "@/app/(dashboard)/profiles/profiles-content";

const SAVE = "budget.setActiveColumn";

/** The one budget, its columns spending `totals` a month, with `active` the saved column. */
function seedBudget(totals: number[], active: number) {
  const columnLabels = totals.map((_, i) => `Level ${i + 1}`);
  setQuery("settings.appSettings.list", [
    { key: SK_BUDGET_ACTIVE_COLUMN, value: active },
  ]);
  setQuery("budget.listProfileChoices", [
    { id: 1, name: "Plan", isActive: true, columnLabels, columnMonths: null },
  ]);
  const allColumnResults = totals.map((totalMonthly) => ({
    totalMonthly,
    categories: [],
  }));
  setQuery("budget.computeActiveSummary", {
    profile: { id: 1, name: "Plan", columnMonths: null },
    columnLabels,
    result: allColumnResults[0],
    allColumnResults,
    rawItems: [],
  });
  setQuery("savings.goalProfileAllocations.list", [
    { goalId: 1, name: "Trip", monthlyContribution: 0 },
  ]);
}

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
  viewer.user = { name: "Alex", role: "admin", permissions: [] };
});

describe("picking a budget column", () => {
  const pick = async () => {
    holdMutation(SAVE);
    seedBudget([4000, 5500], 0);
    render(
      <TooltipProvider>
        <BudgetContent />
      </TooltipProvider>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Usual" }));
    });
    expect(mutationCalls(SAVE)).toEqual([{ column: 1 }]);
    expect(mutationCalls("settings.appSettings.upsert")).toEqual([]);
  };
  const refreshes = () => utilsCalls("projection.invalidate").length;

  it("a viewer with Budget access saves it through the Budget save", async () => {
    viewer.user = { name: "Alex", role: "viewer", permissions: ["budget"] };
    await pick();
  });

  it("refreshes every read of the column once it is saved, not before", async () => {
    await pick();
    expect(refreshes()).toBe(0);
    await act(async () => {
      settleMutation(SAVE);
    });
    expect(
      [
        "projection.invalidate",
        "netWorth.invalidate",
        "retirement.invalidate",
        "savings.invalidate",
        "budget.computeActiveSummary.invalidate",
        "settings.appSettings.list.invalidate",
      ].map((path) => utilsCalls(path).length),
    ).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("is offered only while viewing the active profile", async () => {
    seedBudget([4000, 5500], 0);
    setQuery("budget.listProfileChoices", [
      {
        id: 1,
        name: "Plan",
        isActive: true,
        columnLabels: ["A", "B"],
        columnMonths: null,
      },
      {
        id: 2,
        name: "Other",
        isActive: false,
        columnLabels: ["A", "B"],
        columnMonths: null,
      },
    ]);
    render(
      <TooltipProvider>
        <BudgetContent />
      </TooltipProvider>,
    );
    expect(screen.getByRole("button", { name: "Usual" })).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "View Other" }));
    });

    expect(screen.queryByRole("button", { name: "Usual" })).toBeNull();
  });

  it("refreshes nothing when the save fails", async () => {
    await pick();
    await act(async () => {
      settleMutation(SAVE, { error: new Error("refused") });
    });
    expect(refreshes()).toBe(0);
  });
});

describe("the Savings tab's live pool", () => {
  it.each([
    ["the active column", 1, 2],
    ["its last column when the active one is past it", 4, 2],
  ])("reads %s", (_label, active, level) => {
    seedBudget([4000, 5500], active);
    render(
      <TooltipProvider>
        <ProfilesContent />
      </TooltipProvider>,
    );
    const pool = screen.getByText(new RegExp(`Live pool \\(Level ${level}\\)`));
    expect(pool.textContent).toContain("5,500");
  });
});
