import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScenarioPills } from "@/components/retirement-projection/projection-card/compute-zone";
import {
  scenarioHelpLines,
  type CoastFireScenarioRun,
} from "@/lib/config/display-labels/coast-fire-run";

// The Scenario group's HelpTip needs a Radix TooltipProvider the page mounts.
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const ageLabel = (age: number) => `${age - 39 + 2026} (Alex, ${age})`;

function renderPills(coastFireRun: CoastFireScenarioRun) {
  render(
    <ScenarioPills
      coastFireAvailable
      ageLabel={ageLabel}
      coastFireRun={coastFireRun}
      projectionView="baseline"
      setProjectionView={() => {}}
    />,
  );
}

describe("the Scenario help", () => {
  it("says Coast FIRE loads in the background only with its prefetch setting on", () => {
    expect(scenarioHelpLines(true)[1]).toMatch(
      /background only with Settings' "Always prefetch Coast FIRE simulations" on/,
    );
  });

  it("has no Initial Rate line: that view is gone", () => {
    for (const available of [true, false])
      expect(scenarioHelpLines(available)).toHaveLength(4);
  });

  it("names no year in Coast FIRE's line, available or not", () => {
    for (const available of [true, false])
      expect(scenarioHelpLines(available)[1]).toMatch(/^Coast FIRE: /);
  });

  it("says the button names the simulation's own answer, which the card can show later", () => {
    expect(scenarioHelpLines(true)[1]).toMatch(/simulation's own answer/);
  });
});

describe("ScenarioPills", () => {
  it("before the run, Coast FIRE names no year and Coast FIRE (Today) is its own scenario", () => {
    renderPills(null);
    expect(screen.getByRole("button", { name: "Coast FIRE" })).toBeEnabled();
    const today = screen.getByRole("button", { name: "Coast FIRE (Today)" });
    expect(today).toBeEnabled();
    expect(today).not.toHaveAttribute("title");
  });

  it("for a retiree whose plan passes, names that and no today", () => {
    renderPills("retiredPlanHolds");
    expect(
      screen.getByRole("button", { name: "Coast FIRE: plan passes" }),
    ).toBeEnabled();
    const today = screen.getByRole("button", { name: "Coast FIRE (Today)" });
    expect(today).toBeDisabled();
    expect(today.getAttribute("title")).toMatch(/retired/);
  });

  it("for a retiree whose plan fails, names that and offers no stopping today", () => {
    renderPills("retiredPlanFails");
    expect(
      screen.getByRole("button", { name: "Coast FIRE: plan doesn't pass" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Coast FIRE (Today)" }),
    ).toBeDisabled();
  });

  it("offers the Fixed-return plan and the Coast FIRE views only, with no Initial Rate view", () => {
    renderPills(null);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(
      screen.queryByRole("button", { name: /Initial Rate/ }),
    ).not.toBeInTheDocument();
  });

  it("after the run, Coast FIRE names the run's year and whose age, with no nested brackets", () => {
    renderPills(45);
    expect(
      screen.getByRole("button", { name: "Coast FIRE 2032 (Alex, 45)" }),
    ).toBeEnabled();
  });

  it("when the run's answer is today, Coast FIRE reads today and Coast FIRE (Today) is disabled as the same scenario", () => {
    renderPills("today");
    expect(
      screen.getByRole("button", { name: "Coast FIRE today" }),
    ).toBeEnabled();
    const today = screen.getByRole("button", { name: "Coast FIRE (Today)" });
    expect(today).toBeDisabled();
    expect(today.getAttribute("title")).toMatch(/same scenario/i);
  });

  it("when the run says not reachable, Coast FIRE says so, not the label it had before the run", () => {
    renderPills("unreachable");
    expect(
      screen.getByRole("button", { name: "Coast FIRE: not reachable" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Coast FIRE (Today)" }),
    ).toBeEnabled();
  });
});
