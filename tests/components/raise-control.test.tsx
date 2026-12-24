/**
 * The Spending raise control: a blank raise reads "Follow inflation", a set one reads as a
 * raise a year in dollars, and Follow inflation clears it. The Simulation reads only a blank
 * raise as following inflation, and names inflation's middle range.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SpendingRaiseSection } from "@/components/retirement/sections/spending-raise";
import { simulationSpendingRaise } from "@/components/retirement-projection/simulation/simulation-raise";
import {
  inflationRangeText,
  spendingRaiseChipTip,
  spendingRaiseHelp,
  spendingRaiseText,
} from "@/lib/config/display-labels/retirement-projection";
import { inflationTileTip } from "@/lib/config/display-labels/simulation-results";
import { makeSettings } from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => <span data-testid="help-tip" />,
}));

function renderSetting(spendingRaise: string | null) {
  const mutate = vi.fn();
  render(
    <SpendingRaiseSection
      settings={makeSettings({
        spendingRaise,
        withdrawalStrategy: "fixed",
      })}
      upsertSettings={{ mutate }}
      isEditable
    />,
  );
  return mutate;
}

describe("Spending raise control", () => {
  it("a blank raise reads Follow inflation, with no button to clear it", () => {
    renderSetting(null);
    // The one button is the edit field itself, showing the blank raise.
    expect(
      screen.getAllByRole("button", { name: "Follow inflation" }),
    ).toHaveLength(1);
    expect(screen.getAllByTitle("Click to edit")[0]).toHaveTextContent(
      "Follow inflation",
    );
  });

  it("a set raise reads a year in dollars, and Follow inflation clears it", () => {
    const mutate = renderSetting("0.02");
    expect(
      screen.getByText("2.0% a year (in place of inflation)"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Follow inflation" }));
    expect(mutate.mock.calls[0]![0]).toMatchObject({
      spendingRaise: null,
    });
  });

  it.each([
    ["0.025000", "2.5% a year (in place of inflation)", "2.5"],
    ["0.022500", "2.25% a year (in place of inflation)", "2.25"],
    ["0.020500", "2.05% a year (in place of inflation)", "2.05"],
    ["0.100000", "10.0% a year (in place of inflation)", "10"],
    ["-0.010000", "-1.0% a year (in place of inflation)", "-1"],
  ])(
    "a saved %s reads %s, opens at %s, and leaving it saves nothing",
    (saved, shown, opened) => {
      const mutate = renderSetting(saved);
      fireEvent.click(screen.getByText(shown));
      const input = screen.getByDisplayValue(opened);
      fireEvent.blur(input);
      expect(mutate).not.toHaveBeenCalled();
    },
  );

  it("a typed rate with two decimals saves as typed", () => {
    const mutate = renderSetting("0.025");
    fireEvent.click(screen.getByText("2.5% a year (in place of inflation)"));
    const input = screen.getByDisplayValue("2.5");
    fireEvent.change(input, { target: { value: "2.25" } });
    fireEvent.blur(input);
    expect(mutate.mock.calls[0]![0]).toMatchObject({ spendingRaise: "0.0225" });
  });
});

describe("the Spending raise chip's tip", () => {
  it("says what the raise does on the raise, and what the strategy does off it", () => {
    expect(spendingRaiseChipTip("Fixed", "year_one_and_later")).toBe(
      "How much spending grows each year once you retire, in place of Inflation. Below Inflation, buying power falls each year.",
    );
    expect(spendingRaiseChipTip("VPW", "reference")).toBe(
      spendingRaiseHelp(0.03, "VPW", "reference"),
    );
    expect(spendingRaiseChipTip("VPW", "reference")).toMatch(
      /^VPW's spending is sized from your balance, not by this raise\. Under every strategy/,
    );
  });
});

describe("spendingRaiseText", () => {
  it("words a raise one way, with the Simulation's spread when there is one", () => {
    expect(spendingRaiseText(0.025)).toBe(
      "2.5% a year (in place of inflation)",
    );
    expect(spendingRaiseText(0.025, { simulationSpread: 0.012 })).toBe(
      "2.5% a year ± 1.2%, moves with inflation",
    );
    expect(spendingRaiseText(null, { simulationSpread: 0.012 })).toBe(
      "Follow inflation",
    );
  });

  it("the Simulation's inflation tip names the raise set, or Follow inflation", () => {
    expect(inflationTileTip(0.012, 0.025)).toContain(
      "Your Spending raise: 2.5% a year (in place of inflation).",
    );
    expect(inflationTileTip(0.012, null)).toContain(
      "Your Spending raise: Follow inflation.",
    );
  });
});

describe("the Simulation's spending raise", () => {
  const inputs = {
    withdrawalStrategy: "fixed",
    inflationRate: 0.035,
    spendingRaiseRate: 0.02,
    spendingRaiseSet: true,
  };
  it("is the raise set, null when none is set, for every strategy", () => {
    expect(simulationSpendingRaise(inputs)).toBe(0.02);
    // A typed raise equal to inflation is still the raise typed.
    expect(
      simulationSpendingRaise({ ...inputs, spendingRaiseRate: 0.035 }),
    ).toBe(0.035);
    expect(
      simulationSpendingRaise({
        ...inputs,
        spendingRaiseRate: 0.035,
        spendingRaiseSet: false,
      }),
    ).toBeNull();
    expect(
      simulationSpendingRaise({
        ...inputs,
        withdrawalStrategy: "constant_percentage",
      }),
    ).toBe(0.02);
  });

  it("names inflation's middle range of yearly draws", () => {
    expect(inflationRangeText(0.035, 0.01)).toBe("2 years in 3: 2.5%–4.5%");
  });
});
