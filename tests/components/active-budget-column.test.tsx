/**
 * The active budget column: picking one refreshes the projection once it is saved, and the
 * Profiles page reads a budget with fewer columns at its last one.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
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
});

describe("picking a budget column", () => {
  const pick = async (user: AppUser = { role: "admin" }) => {
    holdMutation(SAVE);
    seedBudget([4000, 5500], 0);
    renderWithApp(
      <TooltipProvider>
        <BudgetContent />
      </TooltipProvider>,
      user,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Usual" }));
    });
    expect(mutationCalls(SAVE)).toEqual([{ column: 1 }]);
    expect(mutationCalls("settings.appSettings.upsert")).toEqual([]);
  };
  const refreshes = () => utilsCalls("projection.invalidate").length;

  it("a viewer with Budget access saves it through the Budget save", async () => {
    await pick({ role: "viewer", permissions: ["budget"] });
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
    renderWithApp(
      <TooltipProvider>
        <BudgetContent />
      </TooltipProvider>,
      { role: "admin" },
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
  const renderSavings = () =>
    renderWithApp(
      <TooltipProvider>
        <ProfilesContent />
      </TooltipProvider>,
      { role: "admin" },
    );

  it.each([
    ["the active column", 1, 2],
    ["its last column when the active one is past it", 4, 2],
  ])("reads %s", (_label, active, level) => {
    seedBudget([4000, 5500], active);
    setQuery("paycheck.computeSummary", {
      jointContribs: [],
      people: [
        {
          person: { name: "Avery" },
          job: { id: 1 },
          rawContribs: [],
          paycheck: {
            periodsPerYear: 12,
            gross: 9000,
            federalWithholding: 900,
            ficaSS: 558,
            ficaMedicare: 130.5,
            preTaxDeductions: [],
            postTaxDeductions: [],
            netPay: 7411.5,
          },
        },
      ],
    });
    renderSavings();
    const pool = screen.getByText(new RegExp(`Live pool \\(Level ${level}\\)`));
    // 7,411.50 take-home less 5,500 budgeted.
    expect(pool.textContent).toContain("1,911.50");
  });

  it("gives no pool while no pay is entered, never the budget as a shortfall", () => {
    seedBudget([4000, 5500], 1);
    renderSavings();
    expect(screen.queryByText(/Live pool/)).toBeNull();
  });
});
