import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProfileGrowthCard } from "@/components/growth/profile-growth-card";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";

const model: ProfileGrowthModel = {
  retirementProfileId: 1,
  glidePath: "default",
  assetClasses: [
    { id: 1, name: "Stocks", isActive: true },
    { id: 2, name: "Bonds", isActive: true },
  ],
  rows: [
    {
      age: 30,
      allocations: [
        { assetClassId: 1, share: 0.9 },
        { assetClassId: 2, share: 0.1 },
      ],
    },
  ],
  customRows: null,
  source: {
    publisher: "Vanguard",
    product: "Invented Funds",
    document: "Invented prospectus",
    date: "January 1, 2026",
    url: "https://example.test/prospectus",
    note: null,
  },
  limitedAges: null,
  stocksNowPercent: 90,
  mixIssue: "none",
  rates: {
    rateSource: "table",
    points: [],
  },
  notes: [],
  revision: "r",
};

describe("ProfileGrowthCard", () => {
  it("labels the picks, shows the mix read-only, has no growth choice and sends the pick", () => {
    const onPick = vi.fn();
    render(
      <ProfileGrowthCard
        model={model}
        settingsHref="/settings"
        editable
        pending={false}
        onPick={onPick}
        onSaveCustom={vi.fn()}
      />,
    );
    expect(screen.getByText("Balanced")).toBeTruthy();
    expect(screen.getByText("Balanced glide path")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Invented prospectus" }).parentElement,
    ).toHaveTextContent(
      "Source: Vanguard, Invented Funds. Invented prospectus, January 1, 2026.",
    );
    expect(screen.queryByText(/^Your own version/)).toBeNull();
    expect(screen.queryByText("Save")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Growth" })).toBeNull();
    // A built-in mix is picked here and edited only in Settings.
    expect(screen.getByRole("heading", { name: "Mix" })).toBeTruthy();
    expect(screen.getByText("Simulation")).toBeTruthy();
    expect(screen.queryByText("Edit this glide path")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Built-in mixes are edited in Settings" })
        .getAttribute("href"),
    ).toBe("/settings");
    fireEvent.click(screen.getByText("Custom"));
    expect(onPick).toHaveBeenCalledWith("custom");
  });

  it("a lock taken mid-edit hides the Custom editor and keeps the typing for the unlock", () => {
    const custom = { ...model, glidePath: "custom" as const };
    const card = (editable: boolean) => (
      <ProfileGrowthCard
        model={custom}
        settingsHref="/settings"
        editable={editable}
        pending={false}
        onPick={vi.fn()}
        onSaveCustom={vi.fn()}
      />
    );
    const view = render(card(true));
    fireEvent.click(screen.getByLabelText("Edit Custom glide path"));
    const cell = "Custom glide path, age 30, Stocks (%)";
    fireEvent.change(screen.getByLabelText(cell), { target: { value: "80" } });
    view.rerender(card(false));
    expect(screen.queryByLabelText(cell)).toBeNull();
    expect(screen.queryByText("Save")).toBeNull();
    view.rerender(card(true));
    expect(screen.getByLabelText(cell)).toHaveValue(80);
  });
});
