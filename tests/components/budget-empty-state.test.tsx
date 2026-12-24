/**
 * The Budget page with no active profile offers the profile list's own create
 * action: no Settings section creates a budget profile.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";
import type { Permission } from "@/lib/config/permissions";

let permissions: Permission[] = ["budget"];
let search = new URLSearchParams();

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({ name: "Alex", role: "viewer", permissions }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => search,
  usePathname: () => "/budget",
}));
vi.mock("@/components/ui/confirm-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/confirm-dialog")>()),
  promptText: vi.fn(async () => "Main"),
}));

// The other tabs' bodies, stood in by their tab's name.
vi.mock("@/components/profiles/salary/salary-profile-manager", () => ({
  SalaryProfileManager: () => <div data-testid="salary" />,
}));
vi.mock(
  "@/components/profiles/contribution/contribution-profile-manager",
  () => ({
    ContributionProfileManager: () => <div data-testid="contributions" />,
  }),
);
vi.mock("@/components/plans/compare-plans", () => ({
  ComparePlans: () => <div data-testid="plans" />,
}));
vi.mock("@/components/profiles/what-if/what-if-tab", () => ({
  WhatIfTab: () => <div data-testid="whatif" />,
}));

import { BudgetContent } from "@/app/(dashboard)/budget/budget-content";
import { ProfilesContent } from "@/app/(dashboard)/profiles/profiles-content";

beforeEach(() => {
  resetTrpcMock();
  search = new URLSearchParams();
  permissions = ["budget"];
  setQuery("budget.computeActiveSummary", { profile: null, result: null });
  setQuery("budget.listProfileChoices", []);
});

describe("Budget page with no budget profile", () => {
  it("creates one from the page", async () => {
    render(<BudgetContent />);
    expect(screen.queryByText(/in Settings/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    await waitFor(() =>
      expect(mutationCalls("budget.createProfile")).toEqual([{ name: "Main" }]),
    );
  });

  it("offers no create action without the budget permission", () => {
    permissions = [];
    render(<BudgetContent />);
    expect(screen.getByText(/No budget profile yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ New" })).toBeNull();
  });
});

describe("Profiles page with no active budget profile", () => {
  const show = (tab: string) => {
    search = new URLSearchParams({ tab });
    render(<ProfilesContent />);
  };
  const emptyNote = () => screen.queryByText(/No budget profile yet/);

  it.each(["salary", "contributions", "plans", "whatif"])(
    "keeps the %s tab",
    (tab) => {
      show(tab);
      expect(screen.getByTestId(tab)).toBeTruthy();
      expect(screen.getByRole("tab", { name: "Salary" })).toBeTruthy();
      expect(emptyNote()).toBeNull();
    },
  );

  it("offers the profile list on the Savings tab", () => {
    permissions = ["budget", "savings"];
    show("savings");
    expect(screen.getByRole("tab", { name: "Salary" })).toBeTruthy();
    expect(emptyNote()).toBeTruthy();
    expect(screen.getByRole("button", { name: "+ New" })).toBeTruthy();
  });
});
