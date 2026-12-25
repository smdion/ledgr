/**
 * Every profile tab has the same shell: a "Profiles" header with a "?" tip and
 * a "+ New" action, a bar and a heading that name the profile on view, and
 * "activate" on every other row. On the tabs in TABS, "+ New" opens a panel.
 *
 * Invented profiles on each tab: "Today" (active) and "Later".
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import type { ComponentProps, ReactElement } from "react";
import type { Permission } from "@/lib/config/permissions";
import { TooltipProvider } from "@/components/ui/tooltip";
import { UserProvider } from "@/lib/context/user-context";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
} from "@/lib/constants/settings-keys";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
  utilsCalledPaths,
} from "./trpc-mock";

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
import { SavingsAllocationPanel } from "@/components/profiles/savings/savings-allocation-panel";
import { confirm, promptText } from "@/components/ui/confirm-dialog";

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
  setQuery(
    "budget.listProfileChoices",
    named.map((p) => ({ ...p, isActive: p.id === 1, columnMonths: null })),
  );
  setQuery("savings.goalProfileAllocations.list", []);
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
      locked={false}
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

/** Savings lists Budget Profiles; its "+ New" asks for a name, as the Budget page's does. */
const savingsTab = (
  over: Partial<ComponentProps<typeof SavingsAllocationPanel>> = {},
) => (
  <SavingsAllocationPanel
    canEdit
    locked={false}
    viewingProfileId={null}
    onSelectProfile={vi.fn()}
    onActivateProfile={vi.fn()}
    {...over}
  />
);

describe.each([
  ...TABS,
  ["Savings", savingsTab()] satisfies [string, ReactElement],
])("%s profiles", (_name, tab) => {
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
});

/** One savings goal, so the Savings tab shows its table. */
const roofGoal = [
  {
    goalId: 5,
    name: "Roof",
    isEmergencyFund: false,
    allocationPercent: null,
    monthlyContribution: 100,
  },
];

/** Every form control on the page that isn't disabled. */
const openControls = () =>
  ["combobox", "textbox", "spinbutton", "checkbox", "radio", "switch"]
    .flatMap((role) => screen.queryAllByRole(role))
    .filter((c) => !c.matches(":disabled"));

describe("the profile tabs' padlock", () => {
  it.each([
    ["Salary", <SalaryProfileManager key="s" canEdit locked />],
    ["Contributions", <ContributionProfileManager key="c" canEdit locked />],
    [
      "Retirement",
      <RetirementProfileManager
        key="r"
        locked
        viewingProfileId={null}
        onViewingProfileChange={vi.fn()}
      >
        <p>The assumptions</p>
      </RetirementProfileManager>,
    ],
    ["Savings", savingsTab({ locked: true })],
  ] satisfies [string, ReactElement][])(
    "locks every control on %s",
    (_name, tab) => {
      setQuery("savings.goalProfileAllocations.list", roofGoal);
      renderTab(tab);
      expect(openControls()).toEqual([]);
    },
  );
});

describe.each(TABS)("%s delete", (_name, tab) => {
  it('asks in a dialog named "Delete profile" before it deletes', async () => {
    renderTab(tab);
    fireEvent.click(screen.getAllByRole("button", { name: /^Delete / })[0]!);
    await waitFor(() =>
      expect(confirm).toHaveBeenCalledWith(
        expect.stringContaining('Delete "'),
        "Delete profile",
      ),
    );
  });
});

describe("Savings reset", () => {
  it('asks in a dialog named "Reset to $0", then resets the profile', async () => {
    setQuery("savings.goalProfileAllocations.list", roofGoal);
    renderTab(savingsTab());
    fireEvent.click(screen.getByRole("button", { name: "Reset all to zero" }));
    await waitFor(() =>
      expect(
        mutationCalls("savings.goalProfileAllocations.resetAllToZero"),
      ).toEqual([{ profileId: 1 }]),
    );
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining('"Today"'),
      "Reset to $0",
    );
  });
});

describe.each(TABS)("%s create panel", (_name, tab) => {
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

describe("Savings, by permission", () => {
  const renderAs = (permissions: Permission[], tab: ReactElement) =>
    render(
      <UserProvider user={{ name: "Sam", role: "viewer", permissions }}>
        <TooltipProvider>{tab}</TooltipProvider>
      </UserProvider>,
    );

  it('"+ New" creates a Budget Profile and opens it', async () => {
    vi.mocked(promptText).mockResolvedValueOnce("Lean");
    setMutationResult("budget.createProfile", { id: 3 });
    const onSelectProfile = vi.fn();
    renderAs(["savings", "budget"], savingsTab({ onSelectProfile }));
    fireEvent.click(screen.getByRole("button", { name: "+ New" }));
    await waitFor(() =>
      expect(mutationCalls("budget.createProfile")).toEqual([{ name: "Lean" }]),
    );
    await waitFor(() => expect(onSelectProfile).toHaveBeenLastCalledWith(3));
  });

  it("an allocation edit refreshes the list's Allocated and Unspent", () => {
    setQuery("savings.goalProfileAllocations.list", [
      {
        goalId: 5,
        name: "Roof",
        isEmergencyFund: false,
        allocationPercent: null,
        monthlyContribution: 100,
      },
    ]);
    renderAs(["savings"], savingsTab());
    const monthly = screen.getByRole("spinbutton", {
      name: "Roof monthly contribution",
    });
    fireEvent.change(monthly, { target: { value: "250" } });
    fireEvent.blur(monthly);
    expect(mutationCalls("savings.goalProfileAllocations.upsert")).toHaveLength(
      1,
    );
    expect(utilsCalledPaths()).toEqual([
      "budget.computeProfileTotals.invalidate",
      "savings.invalidate",
    ]);
  });

  it("without the Budget permission, offers no create and no activate", () => {
    renderAs(["savings"], savingsTab({ viewingProfileId: 2 }));
    expect(screen.getByRole("heading", { name: "Later" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ New" })).toBeNull();
    expect(screen.queryByRole("button", { name: /activate/i })).toBeNull();
  });

  it("in What-If, marks the viewed profile and offers neither", () => {
    renderAs(
      ["savings", "budget"],
      savingsTab({ viewingProfileId: 2, sandbox: true }),
    );
    expect(screen.getByText("VIEWING")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ New" })).toBeNull();
    expect(screen.queryByRole("button", { name: /activate/i })).toBeNull();
  });
});
