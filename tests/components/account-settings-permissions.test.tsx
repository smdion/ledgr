/**
 * Who sees which control on Portfolio → Account & Contribution Settings, and
 * who can open Settings → Integrations. Each control shows for the permission
 * its save asks for (accounts: performance; sub-accounts: portfolio). The
 * contribution's own fields and Integrations stay admin-only (RULES
 * § Security 1).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type { Permission } from "@/lib/config/permissions";
import {
  mutationCalledPaths,
  mutationCalls,
  queryOptions,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "./trpc-mock";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { TooltipProvider } from "@/components/ui/tooltip";
import { ContributionAccountsSettings } from "@/components/contributions/contribution-accounts";
import { IntegrationsSettings } from "@/components/settings/integrations";

const ADMIN: AppUser = { role: "admin" };
const viewer = (...permissions: Permission[]): AppUser => ({
  role: "viewer",
  permissions,
});

beforeEach(() => {
  resetTrpcMock();
  setQuery("people.list", [{ id: 1, name: "Alex" }]);
  setQuery("jobs.list", [{ id: 10, employerName: "Acme" }]);
  setQuery("settings.appSettings.list", [
    { key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: 4 },
  ]);
  setQuery("contributionProfile.list", [{ id: 4, name: "Current Jobs" }]);
  setQuery("contributionProfile.getComparisonData", {
    profiles: [{ id: 4, accountActiveFields: {} }],
  });
  setQuery("performance.performanceAccounts.list", [
    {
      id: 5,
      institution: "Acme Invest",
      accountType: "ira",
      subType: null,
      label: null,
      accountLabel: "Alex IRA (Acme Invest)",
      displayName: null,
      ownerPersonId: 1,
      ownershipType: "individual",
      partsOwner: null,
      parentCategory: "Retirement",
      isActive: true,
      displayOrder: 0,
    },
  ]);
  setQuery("netWorth.portfolioSnapshots.getLatest", {
    snapshot: { id: 42 },
    accounts: [
      {
        id: 7,
        taxType: "preTax",
        subType: null,
        label: null,
        amount: "1000",
        accountType: "ira",
        ownerPersonId: 1,
        isActive: true,
        performanceAccountId: 5,
      },
    ],
  });
  setQuery("contribution.accounts.list", [
    {
      id: 20,
      personId: 1,
      jobId: null,
      accountType: "ira",
      subType: null,
      label: null,
      taxTreatment: "tax_free",
      employerMatchType: "none",
      employerMatchValue: null,
      employerMaxMatchPct: null,
      employerMatchTaxTreatment: "pre_tax",
      hsaCoverageType: null,
      autoMaximize: false,
      isActive: true,
      ownership: "individual",
      performanceAccountId: 5,
      targetAnnual: null,
      allocationPriority: 0,
      notes: null,
      isPayrollDeducted: false,
    },
  ]);
});
afterEach(() => vi.unstubAllGlobals());

/** The card, open, with its one account expanded (Account Settings, when
 *  shown, opens with it). */
function openAccount(user: AppUser) {
  renderWithApp(
    <TooltipProvider>
      <ContributionAccountsSettings />
    </TooltipProvider>,
    user,
  );
  fireEvent.click(
    screen.getByRole("button", { name: /Account & Contribution Settings/ }),
  );
  fireEvent.click(screen.getByText("Alex IRA (Acme Invest)"));
}
const openSection = (name: RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("accounts: Performance access, as the server asks", () => {
  it.each([
    ["a viewer", viewer()],
    ["Portfolio access", viewer("portfolio")],
    ["Contribution Profile access", viewer("contributionProfile")],
  ])("%s sees no add, edit, close or delete", (_who, user) => {
    openAccount(user);
    expect(screen.queryByText("+ Add Account")).toBeNull();
    expect(screen.queryByText("Account Settings")).toBeNull();
    expect(screen.queryByText(/Danger Zone/)).toBeNull();
  });

  it.each([
    ["Performance access", viewer("performance")],
    ["an admin", ADMIN],
  ])("%s adds, edits, closes and deletes", async (_who, user) => {
    const asked = vi.fn((_question: string) => true);
    vi.stubGlobal("confirm", asked);
    openAccount(user);

    fireEvent.click(screen.getByText("+ Add Account"));
    fireEvent.change(screen.getAllByLabelText("Institution")[0]!, {
      target: { value: "New Bank" },
    });
    fireEvent.click(screen.getByText("Create Account"));
    expect(
      mutationCalls("performance.performanceAccounts.create"),
    ).toMatchObject([{ institution: "New Bank" }]);

    const label = screen.getByPlaceholderText("e.g. Long Term, Retirement");
    fireEvent.change(label, { target: { value: "Rainy day" } });
    fireEvent.blur(label);
    expect(
      mutationCalls("performance.performanceAccounts.update"),
    ).toMatchObject([{ id: 5, label: "Rainy day" }]);

    openSection(/Danger Zone/);
    expect(screen.getByText("Close Account")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Delete Account"));
    // Relinking its contributions is an admin's save, so others are told.
    expect(/Only an admin can link them/.test(asked.mock.calls[0]![0])).toBe(
      user.role !== "admin",
    );
    expect(mutationCalls("performance.performanceAccounts.delete")).toEqual([
      { id: 5 },
    ]);
    expect(mutationCalledPaths()).toEqual([
      "performance.performanceAccounts.create",
      "performance.performanceAccounts.delete",
      "performance.performanceAccounts.update",
    ]);
  });
});

describe("sub-accounts: Portfolio access, as the server asks", () => {
  it.each([
    ["a viewer", viewer()],
    ["Performance access", viewer("performance")],
  ])("%s reads them only", (_who, user) => {
    openAccount(user);
    openSection(/Sub-Accounts/);
    expect(screen.getByLabelText(/^Owner of/)).toBeDisabled();
    expect(screen.getByLabelText(/^Tax type of/)).toBeDisabled();
    expect(screen.queryByText("Deactivate")).toBeNull();
    expect(screen.queryByText("+ Add Sub-Account")).toBeNull();
  });

  it.each([
    ["Portfolio access", viewer("portfolio")],
    ["an admin", ADMIN],
  ])("%s edits and adds them", (_who, user) => {
    openAccount(user);
    openSection(/Sub-Accounts/);
    fireEvent.click(screen.getByText("Deactivate"));
    fireEvent.click(screen.getByText("+ Add Sub-Account"));
    fireEvent.click(screen.getByText("Create"));
    expect(
      mutationCalls("netWorth.portfolioSnapshots.updateAccount"),
    ).toMatchObject([{ id: 7, isActive: false }]);
    expect(
      mutationCalls("netWorth.portfolioSnapshots.createAccount"),
    ).toMatchObject([{ snapshotId: 42, performanceAccountId: 5 }]);
    expect(mutationCalledPaths()).toEqual([
      "netWorth.portfolioSnapshots.createAccount",
      "netWorth.portfolioSnapshots.updateAccount",
    ]);
  });
});

describe("SimpleFIN detail: asked only with Portfolio access", () => {
  const paths = [
    "investments.computeAccountInsights",
    "investments.getHoldingsOverview",
  ] as const;

  it.each([
    ["a viewer", viewer(), false],
    ["Portfolio access", viewer("portfolio"), true],
    ["an admin", ADMIN, true],
  ])("%s", (_who, user, asks) => {
    // A query that is switched off stays "pending": nothing may wait on it.
    if (!asks)
      for (const path of paths) setQueryState(path, { isPending: true });
    openAccount(user);
    for (const path of paths) {
      const sent = queryOptions(path).map(
        (o) => (o as { enabled?: boolean }).enabled !== false,
      );
      expect(sent.length, path).toBeGreaterThan(0);
      expect(
        sent.every((s) => s === asks),
        path,
      ).toBe(true);
    }
    // The account still opens to its sections.
    expect(
      screen.getByRole("button", { name: /Sub-Accounts/ }),
    ).toBeInTheDocument();
  });
});

describe("a contribution's match, auto-maximize and Roth IRA route: admin-only here", () => {
  const roth = () => screen.getByText("in Current Jobs").parentElement!;

  it.each([
    ["a viewer", viewer()],
    [
      "every permission this card uses, short of admin",
      viewer("performance", "portfolio", "contributionProfile"),
    ],
  ])("%s gets no form to change them", (_who, user) => {
    openAccount(user);
    openSection(/^Contributions/);
    // The row itself still shows, with the route it takes.
    expect(screen.getByText("Direct")).toBeInTheDocument();
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Remove as funding target")).toBeNull();
    expect(screen.queryByLabelText("Auto Maximize")).toBeNull();
    expect(screen.queryByText("+ Add Contribution")).toBeNull();
  });

  it("an admin can", () => {
    openAccount(ADMIN);
    openSection(/^Contributions/);
    fireEvent.click(screen.getByText("Edit"));
    expect(screen.getByLabelText("Auto Maximize")).toBeEnabled();
    expect(roth().querySelector("select")).toBeEnabled();
    expect(
      screen.getAllByRole("combobox", { name: /Match/ }).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText("+ Add Contribution")).toBeInTheDocument();
  });
});

describe("Settings → Integrations: admin-only", () => {
  const refusal = /can only be configured by an admin/;
  const renderPage = (user: AppUser) =>
    renderWithApp(
      <TooltipProvider>
        <IntegrationsSettings />
      </TooltipProvider>,
      user,
    );

  it.each([
    ["a viewer", viewer()],
    ["Sync access", viewer("sync")],
  ])("%s can't open it", (_who, user) => {
    renderPage(user);
    expect(screen.getByText(refusal)).toBeInTheDocument();
  });

  it("an admin can", () => {
    renderPage(ADMIN);
    expect(screen.queryByText(refusal)).toBeNull();
  });
});
