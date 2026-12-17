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
  stocksNowPercent: 90,
  mixIssue: "none",
  rates: {
    rateSource: "table",
    now: { table: "0.07", mix: "0.0733" },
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
    expect(screen.queryByText("Save")).toBeNull();
    expect(screen.queryByRole("radiogroup", { name: "Growth" })).toBeNull();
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
