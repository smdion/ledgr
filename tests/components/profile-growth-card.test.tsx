import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ProfileGrowthCard } from "@/components/growth/profile-growth-card";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";

const model: ProfileGrowthModel = {
  retirementProfileId: 1,
  glidePath: "default",
  growth: "table",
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
  mixIssue: "none",
  rates: {
    source: "table",
    rateSource: "table",
    shape: "step",
    now: { table: "0.07", mix: "0.0733" },
    points: [],
  },
  notes: [],
  revision: "r",
};

describe("ProfileGrowthCard", () => {
  it("labels the picks, shows the mix read-only and sends the choices", () => {
    const onGrowth = vi.fn();
    const onPick = vi.fn();
    render(
      <ProfileGrowthCard
        model={model}
        settingsHref="/settings"
        editable
        pending={false}
        onPick={onPick}
        onGrowth={onGrowth}
        onSaveCustom={vi.fn()}
      />,
    );
    expect(screen.getByText("Moderate")).toBeTruthy();
    expect(screen.getByText("Moderate glide path")).toBeTruthy();
    expect(screen.queryByText("Save")).toBeNull();
    expect(screen.getByText("7.0% growth rate now.")).toBeTruthy();
    fireEvent.click(screen.getByText("From your glide path"));
    expect(onGrowth).toHaveBeenCalledWith("mix");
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
        onGrowth={vi.fn()}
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
