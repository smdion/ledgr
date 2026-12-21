import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { ScenarioPills } from "@/components/retirement-projection/projection-card/compute-zone";
import {
  scenarioHelpLines,
  type CoastFireScenarioRun,
} from "@/lib/config/display-labels/coast-fire-run";

// The Stop saving group's HelpTip needs a Radix TooltipProvider the page mounts.
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const ageLabel = (age: number) => `${age - 39 + 2026} (Alex, ${age})`;

function renderPills(coastFireRun: CoastFireScenarioRun) {
  render(
    <ScenarioPills
      coastFireAvailable
      retired={false}
      ageLabel={ageLabel}
      coastFireRun={coastFireRun}
      projectionView="baseline"
      setProjectionView={() => {}}
    />,
  );
}

describe("the Stop saving help", () => {
  it("says the Coast FIRE choice's run starts on its own only with the setting on", () => {
    expect(scenarioHelpLines(true)[1]).toMatch(
      /each time you open Retirement only with Settings' "The Coast FIRE Simulation" on/,
    );
  });

  it("says each choice shows the fixed-return line and the Simulation once it has run", () => {
    expect(scenarioHelpLines(true)[4]).toMatch(
      /^Each choice shows the fixed-return line and the Simulation once it has run/,
    );
  });

  it("has no Initial Rate line: that view is gone", () => {
    for (const available of [true, false])
      expect(scenarioHelpLines(available)).toHaveLength(5);
  });

  it("names no year in Coast FIRE's line, available or not", () => {
    for (const available of [true, false])
      expect(scenarioHelpLines(available)[1]).toMatch(
        /^As early as possible \(Coast FIRE\): /,
      );
  });

  it("says the button names the simulation's own answer, which the card can show later", () => {
    expect(scenarioHelpLines(true)[1]).toMatch(/Simulation's own age/);
  });
});

describe("ScenarioPills", () => {
  it("names the group Stop saving and the first button At retirement", () => {
    renderPills(null);
    expect(screen.getByText("Stop saving")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "At retirement" })).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "At an age I pick" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Fixed-return plan" }),
    ).not.toBeInTheDocument();
  });

  it("for a household already retired, the first button says so, before any run", () => {
    render(
      <ScenarioPills
        coastFireAvailable={false}
        retired
        ageLabel={ageLabel}
        coastFireRun={null}
        projectionView="baseline"
        setProjectionView={() => {}}
      />,
    );
    expect(
      screen.getByRole("button", { name: "Already retired" }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "At retirement" }),
    ).not.toBeInTheDocument();
  });

  it("for a household already retired, Today is off before any run, with the reason", () => {
    render(
      <ScenarioPills
        coastFireAvailable
        retired
        ageLabel={ageLabel}
        coastFireRun={null}
        projectionView="baseline"
        setProjectionView={() => {}}
      />,
    );
    const today = screen.getByRole("button", { name: "Today" });
    expect(today).toBeDisabled();
    expect(today.getAttribute("title")).toMatch(/already retired/);
  });

  it("before the run, the Coast FIRE choice names no age and Today is its own answer", () => {
    renderPills(null);
    expect(
      screen.getByRole("button", { name: "As early as possible (Coast FIRE)" }),
    ).toBeEnabled();
    const today = screen.getByRole("button", { name: "Today" });
    expect(today).toBeEnabled();
    expect(today).not.toHaveAttribute("title");
  });

  it("for a retiree whose plan passes, names that and no today", () => {
    renderPills("retiredPlanHolds");
    expect(
      screen.getByRole("button", { name: "Already retired: the plan passes" }),
    ).toBeEnabled();
    const today = screen.getByRole("button", { name: "Today" });
    expect(today).toBeDisabled();
    expect(today.getAttribute("title")).toMatch(/retired/);
  });

  it("for a retiree whose plan fails, names that and offers no stopping today", () => {
    renderPills("retiredPlanFails");
    expect(
      screen.getByRole("button", {
        name: "Already retired: the plan doesn't pass",
      }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Today" })).toBeDisabled();
  });

  it("offers the four Stop saving choices only, with no Initial Rate view", () => {
    renderPills(null);
    expect(screen.getAllByRole("button")).toHaveLength(4);
    expect(
      screen.queryByRole("button", { name: /Initial Rate/ }),
    ).not.toBeInTheDocument();
  });

  it("after the run, the Coast FIRE choice names the run's year and whose age, with no nested brackets", () => {
    renderPills(45);
    expect(
      screen.getByRole("button", { name: "In 2032 (Alex, 45) · Coast FIRE" }),
    ).toBeEnabled();
  });

  it("when the run's answer is today, the Coast FIRE choice reads today and Today is disabled as the same answer", () => {
    renderPills("today");
    expect(
      screen.getByRole("button", { name: "Today · Coast FIRE" }),
    ).toBeEnabled();
    const today = screen.getByRole("button", { name: "Today" });
    expect(today).toBeDisabled();
    expect(today.getAttribute("title")).toMatch(
      /same as the Coast FIRE choice/i,
    );
  });

  it("when the run says not reachable, Coast FIRE says so, not the label it had before the run", () => {
    renderPills("unreachable");
    expect(
      screen.getByRole("button", { name: "No age works · Coast FIRE" }),
    ).toBeEnabled();
    expect(screen.getByRole("button", { name: "Today" })).toBeEnabled();
  });
});
