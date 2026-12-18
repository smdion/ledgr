/**
 * The Spending raise control: a blank raise reads "Follow inflation", a set one reads as a
 * raise a year in dollars, and Follow inflation clears it. The Simulation reads only a blank
 * raise as following inflation, and names inflation's middle range.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RaiseAndRateSection } from "@/components/retirement/sections/raise-and-rate";
import { simulationSpendingRaise } from "@/components/retirement-projection/simulation/simulation-raise";
import { inflationRangeText } from "@/lib/config/display-labels/retirement-projection";
import { makeSettings } from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => <span data-testid="help-tip" />,
}));

function renderSetting(spendingRaise: string | null) {
  const mutate = vi.fn();
  render(
    <RaiseAndRateSection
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
    expect(screen.getByText("2.00% a year (in dollars)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Follow inflation" }));
    expect(mutate.mock.calls[0]![0]).toMatchObject({
      spendingRaise: null,
    });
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
