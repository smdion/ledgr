/**
 * The profile tabs in TABS share one shell: a "Profiles" header with a "?" tip
 * and a "+ New" action that opens the create panel, a bar and a heading that
 * name the profile on view, and "activate" on every other row.
 *
 * Invented profiles on each tab: "Today" (active) and "Later".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UserProvider } from "@/lib/context/user-context";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
} from "@/lib/constants/settings-keys";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
  confirmWithDiff: vi.fn(async () => true),
  promptText: vi.fn(async () => null),
}));

import { SalaryProfileManager } from "@/components/profiles/salary/salary-profile-manager";
import { ContributionProfileManager } from "@/components/profiles/contribution/contribution-profile-manager";
import { RetirementProfileManager } from "@/components/profiles/retirement/retirement-profile-manager";

const named = [
  { id: 1, name: "Today" },
  { id: 2, name: "Later" },
];

beforeEach(() => {
  resetTrpcMock();
  localStorage.clear();
  setQuery(
    "salaryProfile.list",
    named.map((p) => ({
      ...p,
      description: null,
      pinnedCount: 1,
      pinnedSalaryTotal: 90_000,
    })),
  );
  setQuery(
    "contributionProfile.list",
    named.map((p) => ({
      ...p,
      description: null,
      summary: { annualContributions: 12_000, annualEmployerMatch: 3_000 },
    })),
  );
  setQuery(
    "retirement.retirementProfiles.list",
    named.map((p) => ({ ...p, taxParamsYear: null })),
  );
  setQuery("settings.appSettings.list", [
    { key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: 1 },
    { key: SK_ACTIVE_SALARY_PROFILE_ID, value: 1 },
    { key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: 1 },
  ]);
});

const renderTab = (tab: ReactElement) =>
  render(
    <UserProvider user={{ name: "Alex", role: "admin", permissions: [] }}>
      <TooltipProvider>{tab}</TooltipProvider>
    </UserProvider>,
  );

const TABS: [string, ReactElement][] = [
  ["Salary", <SalaryProfileManager key="s" canEdit locked={false} />],
  [
    "Contributions",
    <ContributionProfileManager key="c" canEdit locked={false} />,
  ],
  [
    "Retirement",
    <RetirementProfileManager
      key="r"
      viewingProfileId={null}
      onViewingProfileChange={vi.fn()}
    >
      <p>The assumptions</p>
    </RetirementProfileManager>,
  ],
];

/** The list's header: its title, its tip and its create action. */
const header = () =>
  screen.getByRole("heading", { name: "Profiles" }).parentElement!
    .parentElement!;

describe.each(TABS)("%s profiles", (_name, tab) => {
  it('has the "?" tip and "+ New" in the list header', () => {
    renderTab(tab);
    expect(within(header()).getByText("?")).toBeInTheDocument();
    expect(
      within(header()).getByRole("button", { name: "+ New" }),
    ).toBeInTheDocument();
  });

  it("names the active profile over the detail", () => {
    renderTab(tab);
    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "activate" })).toBeVisible();
  });

  it('"+ New" opens the create panel in place of the profile', () => {
    renderTab(tab);
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    expect(screen.getByLabelText("Name")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    expect(screen.queryByRole("heading", { name: "Today" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "Today" })).toBeInTheDocument();
  });
});
