import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  ProfileGrowthCard,
  type ProfileGrowthCardProps,
} from "@/components/growth/profile-growth-card";
import type { ProfileGrowthModel } from "@/lib/config/growth-model.schema";
import { FIXED_RETURN_PLAN } from "@/lib/config/display-labels/retirement-projection";

const balancedRows = [
  {
    age: 30,
    allocations: [
      { assetClassId: 1, share: 0.9 },
      { assetClassId: 2, share: 0.1 },
    ],
  },
];

const model: ProfileGrowthModel = {
  retirementProfileId: 1,
  growthChoice: "default",
  assetClasses: [
    { id: 1, name: "Stocks", isActive: true },
    { id: 2, name: "Bonds", isActive: true },
  ],
  rows: balancedRows,
  customRows: null,
  customStart: balancedRows,
  typedRates: { rows: [], usedBy: 0, revision: "t" },
  needRows: ["custom", "typedRates"],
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
  rates: [],
  notes: [],
  revision: "r",
  returns: { source: "history", unusedBecause: null },
};

/** The card with every write a spy, for the props a test doesn't name. */
const card = (props: Partial<ProfileGrowthCardProps> = {}) => (
  <ProfileGrowthCard
    model={model}
    settingsHref="/settings"
    editable
    pending={false}
    onPick={vi.fn()}
    onPickReturns={vi.fn()}
    onSaveCustom={vi.fn()}
    onSaveRates={vi.fn(() => Promise.resolve())}
    {...props}
  />
);

const typed: ProfileGrowthModel = {
  ...model,
  growthChoice: "typedRates",
  typedRates: {
    rows: [
      { age: 0, rate: "0.070000" },
      { age: 65, rate: "0.050000" },
    ],
    usedBy: 2,
    revision: "t",
  },
  needRows: ["custom"],
  returns: { source: "history", unusedBecause: "typedRates" },
};

describe("a choice made of rows saved on the card", () => {
  it.each([
    ["Custom", "Custom glide path, age 30, Stocks (%)"],
    ["Your rates by age", "From age"],
  ])(
    "%s with none saved opens ready to type and isn't made until the save",
    (choice, field) => {
      const onPick = vi.fn();
      render(card({ onPick }));
      expect(screen.queryByLabelText(field)).toBeNull();
      fireEvent.click(screen.getByText(choice));
      expect(onPick).not.toHaveBeenCalled();
      expect(screen.getByText(/^This choice isn't made yet\./)).toBeTruthy();
      expect(screen.getByLabelText(field)).toBeTruthy();
      fireEvent.click(screen.getByText("Cancel"));
      expect(screen.queryByLabelText(field)).toBeNull();
      expect(screen.getByText("Balanced glide path")).toBeTruthy();
    },
  );

  it("either is picked at once when its rows are saved", () => {
    const onPick = vi.fn();
    render(card({ model: { ...model, needRows: [] }, onPick }));
    fireEvent.click(screen.getByText("Custom"));
    fireEvent.click(screen.getByText("Your rates by age"));
    expect(onPick.mock.calls).toEqual([["custom"], ["typedRates"]]);
  });

  it("the typed rates show their ages, the rule past the last one, whose swings they take, and who shares them", () => {
    render(card({ model: typed }));
    const rates = screen.getByRole("region", { name: "Your rates by age" });
    expect(rates).toHaveTextContent("0–64");
    expect(rates).toHaveTextContent("65+");
    expect(rates).toHaveTextContent(
      "The last rate applies to every age after it.",
    );
    expect(rates).toHaveTextContent(
      "The swings from year to year come from the Balanced mix.",
    );
    expect(rates).toHaveTextContent("Used by 2 profiles");
    expect(screen.getByText("Balanced glide path")).toBeTruthy();
    expect(
      screen.getByText("Not used: this profile grows at your rates by age."),
    ).toBeTruthy();
  });

  it("the add form names why an age or a rate can't be added, and saves the whole table", () => {
    const onSaveRates = vi.fn(() => Promise.resolve());
    render(card({ model: typed, onSaveRates }));
    fireEvent.click(screen.getByText("+ Age"));
    const add = (age: string, rate: string) => {
      fireEvent.change(screen.getByLabelText("From age"), {
        target: { value: age },
      });
      fireEvent.change(screen.getByLabelText("Growth rate (%)"), {
        target: { value: rate },
      });
      fireEvent.click(screen.getByText("Add"));
    };
    for (const [age, rate, why] of [
      ["", "5", "Enter an age from 0 to 120."],
      ["80", "", "Enter a rate; 7 is 7%."],
      ["65", "4", "Age 65 has a rate already. Edit it in the table."],
      ["40", "7", "Age 40 already gets 7.00%, so there is nothing to add."],
    ] as const) {
      add(age, rate);
      expect(screen.getByRole("alert")).toHaveTextContent(why);
    }
    expect(onSaveRates).not.toHaveBeenCalled();
    add("50", "6");
    expect(onSaveRates).toHaveBeenCalledWith([
      { age: 0, rate: "0.070000" },
      { age: 50, rate: "0.06" },
      { age: 65, rate: "0.050000" },
    ]);
  });

  it("a viewer reads them and can neither choose nor edit", () => {
    render(card({ model: typed, editable: false }));
    for (const pick of screen.getAllByRole("radio"))
      expect(pick).toBeDisabled();
    expect(
      screen.getByText("An admin can type and edit these rates."),
    ).toBeTruthy();
    expect(screen.queryByText("+ Age")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });
});

describe("ProfileGrowthCard", () => {
  it("is one Growth choice for the plan and the Simulation, shows the mix read-only and sends the pick", () => {
    const onPick = vi.fn();
    render(card({ onPick }));
    expect(screen.getByText("Balanced")).toBeTruthy();
    expect(screen.getByText("Balanced glide path")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Invented prospectus" }).parentElement,
    ).toHaveTextContent(
      "Source: Vanguard, Invented Funds. Invented prospectus, January 1, 2026.",
    );
    expect(screen.queryByText(/^Your own version/)).toBeNull();
    expect(screen.queryByText("Save")).toBeNull();
    // A built-in mix is picked here and edited only in Settings.
    expect(screen.getByRole("heading", { name: "Growth choice" })).toBeTruthy();
    expect(screen.getByText(`${FIXED_RETURN_PLAN} + Simulation`)).toBeTruthy();
    expect(screen.queryByText("Edit this glide path")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Built-in mixes are edited in Settings" })
        .getAttribute("href"),
    ).toBe("/settings");
    fireEvent.click(screen.getByText("More stocks"));
    expect(onPick).toHaveBeenCalledWith("aggressive");
  });

  it("Money Guy shows its rates and their source, what Balanced alone would grow at, and nothing to edit", () => {
    const moneyGuy: ProfileGrowthModel = {
      ...model,
      growthChoice: "moneyGuy",
      ownRates: {
        source: {
          publisher: "Money Guy",
          product: "growth rate by age",
          document: "Invented tool",
          date: "read on January 1, 2026",
          url: "https://example.test/tool",
          note: "The page shows no date.",
        },
        startAge: 20,
        startRate: 0.1,
        endAge: 65,
        endRate: 0.055,
        today: {
          age: 40,
          retirementAge: 60,
          rate: 0.08,
          growsInAYear: 0.083,
          mixRates: { now: 0.066, atRetirement: 0.061 },
        },
        onForecasts: true,
      },
    };
    const show = (shown: ProfileGrowthModel) => card({ model: shown });
    const view = render(show(moneyGuy));
    const mix = screen.getByRole("region", {
      name: "Money Guy",
    });
    expect(mix).toHaveTextContent(
      "The primary person's age today sets the plan's rate: 10.0% at 20 or younger, 0.1 pts lower for each year of age, 5.5% at 65 or older. The plan grows at that rate until the year they turn 65, and at 5.5% from then on, whenever it retires. The change at 65 is Ledgr's own step: Money Guy publishes one rate by the age you start, not a rate for each later year. The Simulation's returns swing around the same rates. They include inflation. At age 40 today's rate is 8.0%, compounded monthly, which grows 8.3% in a year. Each January the primary person's age goes up, so today's rate drops by 0.1 pts, until age 65.",
    );
    expect(mix).toHaveTextContent(
      "These are Money Guy's published rates, not a forecast. On market history, the Balanced mix would grow at about 6.6% a year now and 6.1% at age 60, including your plan's inflation.",
    );
    expect(mix).toHaveTextContent("swings from year to year come from");
    expect(mix).toHaveTextContent(
      "Source: Money Guy, growth rate by age. Invented tool, read on January 1, 2026. The page shows no date.",
    );
    // The mix underneath keeps its own source.
    expect(
      screen.getByRole("link", { name: "Invented prospectus" }),
    ).toBeTruthy();
    expect(screen.queryByText(/edited in Settings/)).toBeNull();

    // Retired, with own class figures.
    view.rerender(
      show({
        ...moneyGuy,
        ownRates: {
          ...moneyGuy.ownRates!,
          today: {
            age: 70,
            retirementAge: 62,
            rate: 0.055,
            growsInAYear: 0.056,
            mixRates: null,
          },
          onForecasts: false,
        },
      }),
    );
    expect(mix).toHaveTextContent(
      "At age 70 today's rate is 5.5%, compounded monthly",
    );
    expect(mix).not.toHaveTextContent("Each January");
    expect(mix).not.toHaveTextContent("would grow at about");
  });

  it("with no choice made, no pick is marked and there is no mix to show", () => {
    render(
      card({
        model: {
          ...model,
          growthChoice: null,
          rows: [],
          source: null,
          mixIssue: "no_choice",
        },
      }),
    );
    const choice = screen.getByRole("radiogroup", { name: "Growth choice" });
    expect(choice.querySelector('[aria-checked="true"]')).toBeNull();
    expect(screen.queryByText(/glide path/)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("picks the profile's returns, and greys them with a note when the run doesn't take them", () => {
    const onPickReturns = vi.fn();
    const view = render(card({ onPickReturns }));
    const returns = screen.getByRole("radiogroup", { name: "Returns" });
    expect(returns).toHaveTextContent("Market history (1961–2026)");
    fireEvent.click(screen.getByText("Vanguard's forecast"));
    expect(onPickReturns).toHaveBeenCalledWith("forecast");
    view.rerender(
      card({
        model: {
          ...model,
          growthChoice: "moneyGuy",
          returns: { source: "history", unusedBecause: "moneyGuy" },
        },
        onPickReturns,
      }),
    );
    expect(
      screen.getByText("Not used: Money Guy grows at its own rates."),
    ).toBeTruthy();
    onPickReturns.mockClear();
    fireEvent.click(screen.getByText("Vanguard's forecast"));
    expect(onPickReturns).not.toHaveBeenCalled();
  });

  it("a lock taken mid-edit hides the Custom editor and keeps the typing for the unlock", () => {
    const custom: ProfileGrowthModel = {
      ...model,
      growthChoice: "custom",
      customRows: balancedRows,
      needRows: ["typedRates"],
    };
    const onCustom = (editable: boolean) => card({ model: custom, editable });
    const view = render(onCustom(true));
    fireEvent.click(screen.getByLabelText("Edit Custom glide path"));
    const cell = "Custom glide path, age 30, Stocks (%)";
    fireEvent.change(screen.getByLabelText(cell), { target: { value: "80" } });
    view.rerender(onCustom(false));
    expect(screen.queryByLabelText(cell)).toBeNull();
    expect(screen.queryByText("Save")).toBeNull();
    view.rerender(onCustom(true));
    expect(screen.getByLabelText(cell)).toHaveValue(80);
  });
});
