import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

// Smoke tests for src/components/settings/tax-data.tsx — the shell that
// consolidates IRS Limits / Tax Brackets / LTCG Brackets / IRMAA Tables
// behind one left-column sub-nav + one shared year toggle. The 4
// underlying child components are rendered for real (unmocked), same
// pattern as settings-contribution-limits.test.tsx — only trpc and
// usePersistedSetting are mocked; the user is signed in through
// renderWithApp.

let currentRole: "admin" | "viewer" = "admin";

// Stateful in-memory usePersistedSetting so left-nav/year-toggle clicks
// actually persist across re-renders within a test, matching the real
// hook's contract (unlike the fixed-initial-value mock some other smoke
// tests use, which would make the section/year toggles inert here).
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/lib/hooks/use-persisted-setting", () => {
  return {
    usePersistedSetting: <T,>(key: string, initial: T) => {
      const [value, setValue] = React.useState<T>(
        (store.has(key) ? store.get(key) : initial) as T,
      );
      const set = (v: T) => {
        store.set(key, v);
        setValue(v);
      };
      return [value, set];
    },
  };
});

// The tables' rows, registered with the tRPC stand-in in beforeEach.
const { limits2025, taxBrackets2025, taxBrackets2024, ltcg2025 } = vi.hoisted(
  () => ({
    // One row of 2025 data per table (enough for each child to render its
    // "has data" branch), plus a second 2024 row on Tax Brackets only — so
    // the union toggle shows two years with different coverage, and IRMAA
    // (no data for either year) exercises the new empty-year state.
    limits2025: [
      {
        id: 1,
        taxYear: 2025,
        limitType: "ss_wage_base",
        value: "176100",
        notes: null,
        shippedSources: [],
      },
    ],
    taxBrackets2025: [
      {
        id: 1,
        taxYear: 2025,
        filingStatus: "MFJ" as const,
        w4Checkbox: false,
        brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
      },
    ],
    taxBrackets2024: [
      {
        id: 2,
        taxYear: 2024,
        filingStatus: "MFJ" as const,
        w4Checkbox: false,
        brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
      },
    ],
    ltcg2025: [
      {
        id: 1,
        taxYear: 2025,
        filingStatus: "MFJ" as const,
        brackets: [{ threshold: 0, rate: 0 }],
      },
    ],
  }),
);

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { TaxDataSettings } from "@/components/settings/tax-data";
import { SK_SETTINGS_TAX_DATA_SECTION } from "@/lib/constants/settings-keys";

describe("TaxDataSettings smoke", () => {
  beforeEach(() => {
    currentRole = "admin";
    store.clear();
    resetTrpcMock();
    setQuery("settings.appSettings.list", []);
    setQuery("settings.contributionLimits.list", limits2025);
    setQuery("settings.taxBrackets.list", [
      ...taxBrackets2025,
      ...taxBrackets2024,
    ]);
    setQuery("settings.ltcgBrackets.list", ltcg2025);
    setQuery("settings.irmaaBrackets.list", []);
  });

  it("opens the first section when the stored one is gone", () => {
    store.set(SK_SETTINGS_TAX_DATA_SECTION, "fpl");
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    expect(screen.getByRole("tab", { name: "IRS Limits" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    store.delete(SK_SETTINGS_TAX_DATA_SECTION);
  });

  it("defaults to the IRS Limits section", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    expect(screen.getByText("Contribution & Tax Limits")).toBeVisible();
  });

  it("switches sections via the left nav (all stay mounted, visibility toggles)", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    // happy-dom doesn't load Tailwind, so `.hidden` has no computed display —
    // assert on the wrapper class the nav toggles + the active nav button
    // highlight rather than on toBeVisible(). Each section is a Card; its
    // parent is the wrapper the nav toggles.
    const wrapperOf = (title: string) =>
      screen
        .getByRole("heading", { name: title })
        .closest(".bg-surface-primary")!.parentElement!;
    const limitsWrapper = () => wrapperOf("Contribution & Tax Limits");
    const taxWrapper = () => wrapperOf("Tax Brackets");

    expect(limitsWrapper()).not.toHaveClass("hidden");
    expect(taxWrapper()).toHaveClass("hidden");

    fireEvent.click(screen.getByRole("tab", { name: "Tax Brackets" }));

    expect(screen.getByRole("tab", { name: "Tax Brackets" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(limitsWrapper()).toHaveClass("hidden");
    expect(taxWrapper()).not.toHaveClass("hidden");
  });

  it("shows per-year coverage counts on the shared year toggle", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    // 2025 has a row in every table except IRMAA (empty, tests the
    // empty-year state below) = 3/4; 2024 only in Tax Brackets = 1/4.
    expect(screen.getByText(/3\/4/)).toBeInTheDocument();
    expect(screen.getByText(/1\/4/)).toBeInTheDocument();
  });

  it("shows an empty state for a section with no data for the active year", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    fireEvent.click(
      screen.getByRole("tab", { name: "Medicare Surcharge (IRMAA) Tables" }),
    );
    expect(
      screen.getByText(/No Medicare surcharge brackets configured for 2025/),
    ).toBeVisible();
  });

  it("switching the shared year changes what every section shows", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("tab", { name: /2024/ }));
    fireEvent.click(screen.getByRole("tab", { name: "IRS Limits" }));
    expect(screen.getByText(/No limits configured for 2024 yet/)).toBeVisible();
  });

  it("deletes a year whole, once confirmed; a year Ledgr ships offers no delete", () => {
    setQuery(
      "settings.contributionLimits.list",
      limits2025.map((l) => ({ ...l, shipped: true })),
    );
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    expect(screen.queryByText("Delete 2025")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: /2024/ }));
    fireEvent.click(screen.getByText("Delete 2024"));
    expect(
      screen.getByText("Delete all 2024 tax data? This cannot be undone."),
    ).toBeInTheDocument();
    expect(mutationCalls("settings.taxData.deleteYear")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(mutationCalls("settings.taxData.deleteYear")).toEqual([
      { year: 2024 },
    ]);
  });

  it("offers a viewer no Delete", () => {
    currentRole = "viewer";
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    fireEvent.click(screen.getByRole("tab", { name: /2024/ }));
    expect(screen.queryByText("Delete 2024")).toBeNull();
  });

  it("hides the year toggle on the growth section (no year axis)", () => {
    renderWithApp(<TaxDataSettings />, { role: currentRole });
    expect(screen.getByRole("tab", { name: /2025/ })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("tab", { name: "Growth and glide paths" }),
    );
    expect(screen.queryByRole("tab", { name: /2025/ })).toBeNull();
  });
});
