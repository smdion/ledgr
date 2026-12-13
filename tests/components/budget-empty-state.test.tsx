/**
 * The Budget page with no active profile offers the profile list's own create
 * action: no Settings section creates a budget profile.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";
import type { Permission } from "@/lib/config/permissions";

let permissions: Permission[] = ["budget"];

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({ name: "Alex", role: "viewer", permissions }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/budget",
}));
vi.mock("@/components/ui/confirm-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/confirm-dialog")>()),
  promptText: vi.fn(async () => "Main"),
}));

import { BudgetContent } from "@/app/(dashboard)/budget/budget-content";

beforeEach(() => {
  resetTrpcMock();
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
