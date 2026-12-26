import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";

// Smoke tests for src/components/settings/contribution-limits.tsx — IRS
// contribution limit / FICA / standard-deduction editor. Part of closing
// the zero-coverage gap on src/components/settings/ (RBAC/credentials/
// limits) outside the integrations/ subfolder (covered elsewhere).
// InlineEdit and account-types config are used unmocked — they're stable,
// presentational/data-driven building blocks (matches the leaf-component
// smoke pattern from tests/components/networth-sections-smoke.test.tsx).
//
// `year` is a controlled prop as of the Tax Data consolidation (the
// shared year toggle now lives in the TaxDataSettings parent shell, see
// settings-tax-data.test.tsx) — tests pass it directly instead of
// clicking an in-component year tab.

let user: AppUser = { role: "admin" };

const mockLimits2025 = [
  {
    id: 1,
    taxYear: 2025,
    limitType: "ss_wage_base",
    value: "176100",
    notes: null,
    shippedSources: [
      {
        name: "IRS Publication 15 (2025)",
        url: "https://www.irs.gov/pub/irs-prior/p15--2025.pdf",
      },
    ],
  },
  {
    id: 2,
    taxYear: 2025,
    limitType: "fica_ss_rate",
    value: "0.062",
    notes: null,
    shippedSources: [],
  },
  {
    id: 3,
    taxYear: 2025,
    limitType: "fica_medicare_rate",
    value: "0.0145",
    notes: null,
    shippedSources: [],
  },
];

const mockLimits2024 = [
  {
    id: 4,
    taxYear: 2024,
    limitType: "ss_wage_base",
    value: "168600",
    notes: null,
    shippedSources: [],
  },
];

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
} from "./trpc-mock";

beforeEach(() => {
  resetTrpcMock();
  setQuery("settings.contributionLimits.list", [
    ...mockLimits2025,
    ...mockLimits2024,
  ]);
  // Its old stand-in never settled; update/create/delete did.
  holdMutation("settings.contributionLimits.resetToShipped");
});

import { ContributionLimitsSettings } from "@/components/settings/contribution-limits";

describe("ContributionLimitsSettings smoke", () => {
  it("links each shipped figure's source document", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    const link = screen.getByRole("link", {
      name: "IRS Publication 15 (2025)",
    });
    expect(link).toHaveAttribute(
      "href",
      "https://www.irs.gov/pub/irs-prior/p15--2025.pdf",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  beforeEach(() => {
    user = { role: "admin" };
  });

  it("renders the FICA/Medicare group for the given year", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    expect(screen.getByText("Contribution & Tax Limits")).toBeInTheDocument();
    expect(screen.getByText("Social Security & Medicare")).toBeInTheDocument();
  });

  it("shows a change indicator when a value differs from the prior year", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    // ss_wage_base changed 168600 -> 176100, an increase, so an up arrow
    // with the prior-year value in its title should render.
    expect(screen.getByTitle(/2024: \$168,600/)).toBeInTheDocument();
  });

  it("renders the prior year's own data when given that year directly", () => {
    renderWithApp(<ContributionLimitsSettings year={2024} />, user);
    expect(screen.getByText("$168,600.00")).toBeInTheDocument();
  });

  it("shows the Delete-year action for admins", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    expect(screen.getByText("Delete 2025")).toBeInTheDocument();
  });

  it("hides admin-only controls (Delete year, edit affordances) for a viewer", () => {
    user = { role: "viewer" };
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    expect(screen.queryByText("Delete 2025")).toBeNull();
  });

  it("saves an edited limit via InlineEdit", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    // ss_wage_base displays as currency; click to enter edit mode.
    const display = screen.getByText("$176,100.00");
    fireEvent.click(display);
    const input = screen.getByDisplayValue("176100");
    fireEvent.change(input, { target: { value: "180000" } });
    fireEvent.blur(input);
    expect(mutationCalls("settings.contributionLimits.update")).toContainEqual(
      expect.objectContaining({
        id: 1,
        limitType: "ss_wage_base",
        value: "180000",
      }),
    );
  });

  it.each([
    ["6.20%", "6.2"],
    ["$176,100.00", "176100"],
  ])("a cleared limit (%s) saves nothing, never 0", (shown, opened) => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    fireEvent.click(screen.getByText(shown));
    const input = screen.getByDisplayValue(opened);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.blur(input);
    expect(mutationCalls("settings.contributionLimits.update")).toEqual([]);
  });

  it("+ Set adds a carried 0, which the real figure replaces when it ships", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    fireEvent.click(screen.getAllByText("+ Set")[0]!);
    expect(mutationCalls("settings.contributionLimits.create")).toEqual([
      expect.objectContaining({ taxYear: 2025, value: "0", carried: true }),
    ]);
  });

  it("refuses a typed -5 for a percent limit", () => {
    renderWithApp(<ContributionLimitsSettings year={2025} />, user);
    fireEvent.click(screen.getByText("6.20%"));
    const input = screen.getByDisplayValue("6.2");
    fireEvent.change(input, { target: { value: "-5" } });
    fireEvent.blur(input);
    expect(mutationCalls("settings.contributionLimits.update")).toEqual([]);
  });

  it("copies a year's limits Ledgr knows, leaving a key it doesn't know behind", async () => {
    setQuery("settings.contributionLimits.list", [
      ...mockLimits2025,
      {
        id: 9,
        taxYear: 2025,
        limitType: "household_own_cap",
        value: "1000",
        notes: null,
        shippedSources: [],
      },
    ]);
    renderWithApp(<ContributionLimitsSettings year={2026} />, user);
    fireEvent.change(screen.getByLabelText("Copy from:"), {
      target: { value: "2025" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() =>
      expect(mutationCalls("settings.contributionLimits.create")).toHaveLength(
        mockLimits2025.length,
      ),
    );
    expect(
      mutationCalls("settings.contributionLimits.create").map(
        (c) => (c as { limitType: string }).limitType,
      ),
    ).toEqual(mockLimits2025.map((l) => l.limitType));
  });
});
