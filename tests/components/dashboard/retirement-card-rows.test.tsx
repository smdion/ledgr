import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  renderCoastFireRow,
  renderWithdrawalRow,
} from "@/components/dashboard/retirement-card-rows";
import { coastFireReadingFor as readingFor } from "../../fixtures/coast-fire-reading";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text?: string }) => <span title={text} />,
}));

type Settings = Parameters<typeof renderWithdrawalRow>[0];
const rowFor = (withdrawalStrategy: string) =>
  render(renderWithdrawalRow({ withdrawalStrategy } as Settings, 40000));

describe("the baseline withdrawal row's strategy", () => {
  it("names the strategy a stored key runs as", () => {
    rowFor("guyton_klinger");
    expect(
      screen.getByText(/Guardrails \(Guyton-Klinger\), varies/),
    ).toBeTruthy();
  });

  it("names Fixed Real, not a varying strategy, for a key no strategy has", () => {
    rowFor("retired_strategy");
    expect(screen.getByText(/\(Fixed Real\)/)).toBeTruthy();
    expect(screen.queryByText(/varies/)).toBeNull();
  });
});

const found55 = { status: "found" as const, age: 55 };
const coastRowFor = (...args: Parameters<typeof readingFor>) =>
  render(renderCoastFireRow(readingFor(...args)));

describe("the Coast FIRE row's answer, worded as the Retirement card words it", () => {
  it("marks Baseline's answer as Baseline's before the Simulation runs", () => {
    coastRowFor(found55, undefined);
    expect(screen.getByText("Fixed-return plan: 2035")).toBeTruthy();
    expect(screen.getByText("(simulated: not run yet)")).toBeTruthy();
  });

  it("names no run state when the Simulation isn't set up", () => {
    coastRowFor(found55, undefined, "no_presets");
    expect(screen.getByText("Fixed-return plan: 2035")).toBeTruthy();
    expect(screen.queryByText(/simulated:/)).toBeNull();
  });

  it("says Baseline's 'already' plainly, not as a final answer", () => {
    coastRowFor({ status: "already_coast", age: 46 }, undefined);
    expect(screen.getByText("Fixed-return plan: already there")).toBeTruthy();
    expect(screen.queryByText(/Already Coast/)).toBeNull();
  });

  it("shows the later of the two answers once the Simulation has run", () => {
    coastRowFor(found55, { status: "found", age: 58 });
    expect(screen.getByText("2038")).toBeTruthy();
    expect(screen.getByText("(simulated: 2038)")).toBeTruthy();
  });

  it("shows the Simulation's age when Baseline alone says already", () => {
    coastRowFor(
      { status: "already_coast", age: 46 },
      { status: "found", age: 48 },
    );
    expect(screen.getByText("2028")).toBeTruthy();
    expect(screen.queryByText(/Already Coast/)).toBeNull();
  });
});

describe("the Coast FIRE row's simulated verdict", () => {
  it("says a retiree's unreachable Simulation verdict is the plan failing", () => {
    coastRowFor(
      { status: "unreachable", age: null, retired: true },
      { status: "unreachable", age: null, retired: true },
    );
    expect(
      screen.getByText(/simulated: Already retired: the plan doesn't pass/),
    ).toBeTruthy();
  });

  it("keeps 'Not reachable' for a household still working", () => {
    coastRowFor(found55, { status: "unreachable", age: null });
    expect(screen.getByText(/simulated: Not reachable/)).toBeTruthy();
  });
});
