/**
 * The Retirement Profiles list: a new or duplicated profile is a full copy
 * that opens for viewing and leaves the active profile as it was.
 *
 * Invented profiles: "Current" (active) and "Retire Early".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UserProvider } from "@/lib/context/user-context";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
  promptText: vi.fn(async () => "Retire at 60"),
}));

import { RetirementProfileManager } from "@/components/profiles/retirement/retirement-profile-manager";

beforeEach(() => {
  resetTrpcMock();
  localStorage.clear();
  setQuery("retirement.retirementProfiles.list", [
    { id: 1, name: "Current", taxParamsYear: null },
    { id: 2, name: "Retire Early", taxParamsYear: null },
  ]);
  setQuery("settings.taxBrackets.list", [{ taxYear: 2025 }, { taxYear: 2026 }]);
  setQuery("settings.appSettings.list", [
    { key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: 1 },
  ]);
});

function renderManager(role: "admin" | "viewer" = "admin", locked = false) {
  const onViewingProfileChange = vi.fn();
  render(
    <UserProvider user={{ name: "Alex", role, permissions: [] }}>
      <TooltipProvider>
        <RetirementProfileManager
          locked={locked}
          viewingProfileId={2}
          onViewingProfileChange={onViewingProfileChange}
        >
          <p>The assumptions</p>
        </RetirementProfileManager>
      </TooltipProvider>
    </UserProvider>,
  );
  return onViewingProfileChange;
}

describe("RetirementProfileManager", () => {
  it("a duplicated profile opens for viewing; the active profile stays", async () => {
    setMutationResult("retirement.retirementProfiles.duplicate", { id: 3 });
    const onView = renderManager();
    fireEvent.click(screen.getAllByRole("button", { name: "duplicate" })[1]!);
    await waitFor(() =>
      expect(mutationCalls("retirement.retirementProfiles.duplicate")).toEqual([
        { sourceProfileId: 2, name: "Retire at 60" },
      ]),
    );
    await waitFor(() => expect(onView).toHaveBeenLastCalledWith(3));
    expect(mutationCalls("settings.appSettings.upsert")).toEqual([]);
  });

  it('"+ New" copies the viewed profile, or another one the household picks', () => {
    setMutationResult("retirement.retirementProfiles.duplicate", { id: 3 });
    const onView = renderManager();
    expect(screen.getByText("The assumptions")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    expect(screen.queryByText("The assumptions")).toBeNull();
    expect(screen.getByLabelText("Copy of")).toHaveValue("2");
    fireEvent.change(screen.getByLabelText("Copy of"), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Lean" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(mutationCalls("retirement.retirementProfiles.duplicate")).toEqual([
      { sourceProfileId: 1, name: "Lean" },
    ]);
    expect(onView).toHaveBeenLastCalledWith(3);
    expect(screen.getByText("The assumptions")).toBeInTheDocument();
  });

  it("the bar's tax-law picker writes the viewed profile's year", () => {
    renderManager();
    fireEvent.change(
      screen.getByRole("combobox", { name: "Tax law year for Retire Early" }),
      { target: { value: "2025" } },
    );
    expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
      { id: 2, taxParamsYear: 2025 },
    ]);
  });

  it("the profile tabs' padlock locks the bar's tax-law picker", () => {
    renderManager("admin", true);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("Latest (auto)")).toBeInTheDocument();
  });

  it("a non-admin can change nothing", () => {
    renderManager("viewer");
    expect(
      screen.queryByText("Only an admin can add Retirement Profiles."),
    ).toBeNull();
    for (const name of ["+ New", "duplicate", "activate", "Activate"])
      expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });
});
