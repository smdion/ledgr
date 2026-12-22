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
  returns: { source: "history", unusedBecause: null },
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
        onPickReturns={vi.fn()}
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

  it("Money Guy shows its rates and their source, what Balanced alone would grow at, and nothing to edit", () => {
    const moneyGuy: ProfileGrowthModel = {
      ...model,
      glidePath: "moneyGuy",
      ownRates: {
        source: {
          publisher: "Money Guy",
          product: "yearly growth rates by age",
          document: "Invented tool",
          date: "read on January 1, 2026",
          url: "https://example.test/tool",
          note: "The page shows no date.",
        },
        startAge: 20,
        startRate: 0.1,
        endRate: 0.055,
        today: {
          age: 40,
          retirementAge: 60,
          rate: 0.0775,
          mixRates: { now: 0.066, atRetirement: 0.061 },
        },
        onForecasts: true,
      },
    };
    const show = (shown: ProfileGrowthModel) => (
      <ProfileGrowthCard
        model={shown}
        settingsHref="/settings"
        editable
        pending={false}
        onPick={vi.fn()}
        onPickReturns={vi.fn()}
        onSaveCustom={vi.fn()}
      />
    );
    const view = render(show(moneyGuy));
    const mix = screen.getByRole("region", {
      name: "Money Guy (Balanced glide path)",
    });
    expect(mix).toHaveTextContent(
      "grows at Money Guy's yearly rates, which include inflation: 10.0% up to age 20, sliding evenly to 5.5% when the plan retires, and 5.5% after. On this profile that is 7.8% a year now, at age 40. The slide ends at age 60.",
    );
    expect(mix).toHaveTextContent(
      "These rates are Money Guy's own, not a forecast. On market history, the Balanced mix would grow at about 6.6% a year now and 6.1% at age 60, including your plan's inflation.",
    );
    expect(mix).toHaveTextContent("swings from year to year come from");
    expect(mix).toHaveTextContent(
      "Source: Money Guy, yearly growth rates by age. Invented tool, read on January 1, 2026. The page shows no date.",
    );
    expect(mix).toHaveTextContent("Your growth rate table sets only");
    // The mix underneath keeps its own source.
    expect(
      screen.getByRole("link", { name: "Invented prospectus" }),
    ).toBeTruthy();
    expect(screen.queryByText(/edited in Settings/)).toBeNull();

    // Retired, with own class figures and no typed table.
    view.rerender(
      show({
        ...moneyGuy,
        rates: { rateSource: "rule", points: [] },
        ownRates: {
          ...moneyGuy.ownRates!,
          today: { age: 70, retirementAge: 62, rate: 0.055, mixRates: null },
          onForecasts: false,
        },
      }),
    );
    expect(mix).toHaveTextContent("This plan has retired, so that is 5.5%");
    expect(mix).not.toHaveTextContent("would grow at about");
    expect(mix).not.toHaveTextContent("Your growth rate table sets only");
  });

  it("picks the profile's returns, and greys them with a note when the run doesn't take them", () => {
    const onPickReturns = vi.fn();
    const card = (shown: ProfileGrowthModel) => (
      <ProfileGrowthCard
        model={shown}
        settingsHref="/settings"
        editable
        pending={false}
        onPick={vi.fn()}
        onPickReturns={onPickReturns}
        onSaveCustom={vi.fn()}
      />
    );
    const view = render(card(model));
    const returns = screen.getByRole("radiogroup", { name: "Returns" });
    expect(returns).toHaveTextContent("Market history (1961–2026)");
    fireEvent.click(screen.getByText("Vanguard's forecast (more cautious)"));
    expect(onPickReturns).toHaveBeenCalledWith("forecast");
    view.rerender(
      card({
        ...model,
        glidePath: "moneyGuy",
        returns: { source: "history", unusedBecause: "ownRates" },
      }),
    );
    expect(
      screen.getByText("Not used: Money Guy uses its own growth rates."),
    ).toBeTruthy();
    onPickReturns.mockClear();
    fireEvent.click(screen.getByText("Vanguard's forecast (more cautious)"));
    expect(onPickReturns).not.toHaveBeenCalled();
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
        onPickReturns={vi.fn()}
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
