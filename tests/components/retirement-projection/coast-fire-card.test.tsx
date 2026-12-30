import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CoastFireCard } from "@/components/retirement-projection/coast-fire-card";

// CoastFireCard words the Coast FIRE reading: each verdict's headline, the Simulation's detail
// line, and the Run line before the run. tests/pure/retirement/coast-fire-reading.test.ts
// covers how the reading picks its verdict.

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
import { resetTrpcMock, setQuery } from "../trpc-mock";
import type { CoastFireReading as Reading } from "@/lib/pure/retirement/coast-fire-reading";

const READING = "projection.readings.getCoastFire";

beforeEach(() => resetTrpcMock());

// FigureTile renders a HelpTip for its help prop, which needs a Radix
// TooltipProvider ancestor CoastFireCard doesn't supply on its own. Stub it out.
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const baseInput: Parameters<typeof CoastFireCard>[0]["input"] = {
  snapshotId: 1,
};
const sustainable = { withdrawalToday: 40000, expensesToday: 45000 };
const when = (age: number) => ({
  year: 1980 + age,
  ages: [
    { person: "Alex", age },
    { person: "Sam", age: age - 3 },
  ],
  label: `${1980 + age} (Alex ${age}, Sam ${age - 3})`,
});
const ranAt = "2026-01-01T00:00:00.000Z";
const simulated = (
  overrides: Partial<Extract<Reading["simulated"], { ranAt: unknown }>> = {},
) => ({
  status: "found" as const,
  coastFireAge: 55,
  retired: false,
  successRate: 0.92,
  stopNowSuccessRate: 0.6,
  stopNowTone: "red" as "green" | "amber" | "red",
  confidenceThreshold: 0.9,
  ranAt,
  ...overrides,
});

function readingIs(overrides: Partial<Reading> = {}) {
  setQuery(READING, {
    topic: "coastFire",
    asOf: { year: 2026, age: 46 },
    baseline: { absent: "notConfigured", why: null },
    leads: "baseline",
    verdict: { kind: "baseline", answer: 52, sustainable },
    when: when(52),
    simulated: { absent: "notRun" },
    simulatedAnswer: null,
    sentence: "",
    notes: [],
    ...overrides,
  });
}

describe("CoastFireCard", () => {
  it("renders a placeholder dash while the reading loads", () => {
    setQuery(READING, undefined);
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText("Coast FIRE")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it("renders 'Not reachable' with why", () => {
    readingIs({
      verdict: { kind: "notReachable", why: "needsContributions" },
      when: null,
    });
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText("Not reachable")).toBeInTheDocument();
    expect(
      screen.getByText("Needs contributions through retirement."),
    ).toBeInTheDocument();
  });

  it("says a retiree's 'Not reachable' is the plan failing", () => {
    readingIs({
      verdict: { kind: "notReachable", why: "retiredPlanFails" },
      when: null,
    });
    render(<CoastFireCard input={baseInput} />);
    expect(
      screen.getByText("Already retired: the plan doesn't pass."),
    ).toBeInTheDocument();
  });

  it("before the run, Baseline's 'already' is marked as Baseline's, in a neutral color, with no ✓", () => {
    readingIs({
      verdict: { kind: "baseline", answer: "already", sustainable },
      when: "today",
    });
    render(<CoastFireCard input={baseInput} />);
    const headline = screen.getByText("Fixed-return plan: already there");
    expect(headline.className).toContain("text-secondary");
    expect(screen.queryByText(/✓/)).toBeNull();
  });

  it("before the run, Baseline's year is marked as Baseline's", () => {
    readingIs();
    render(<CoastFireCard input={baseInput} />);
    expect(
      screen.getByText("Fixed-return plan: 2032 (Alex 52, Sam 49)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^\$40,000.* first-year withdrawal$/),
    ).toBeInTheDocument();
    expect(screen.getByText(/^vs \$45,000.* spending$/)).toBeInTheDocument();
  });

  it("after the run, words the combined year and when the simulation last ran", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "age", age: 55, sustainable },
      when: when(55),
      simulated: simulated(),
      simulatedAnswer: when(55),
    });
    render(<CoastFireCard input={baseInput} onRunSimulation={() => {}} />);
    expect(screen.getByText("2035 (Alex 55, Sam 52)")).toBeInTheDocument();
    const found = screen.getByText("92% simulated");
    expect(found).toHaveClass("text-green-700");
    expect(found.parentElement).toHaveTextContent(
      "Stopping in 2035 (Alex 55, Sam 52): 92% simulated✓",
    );
    const today = screen.getByText("60% simulated");
    expect(today).toHaveClass("text-red-700");
    expect(today.parentElement).toHaveTextContent(
      "Stopping today: 60% simulated",
    );
    expect(today.parentElement).not.toHaveTextContent("✓");
    expect(screen.getByText(/Simulated, last run/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
  });

  it("shows 'Already there ✓' when both answers say so", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "already", sustainable },
      when: "today",
      simulated: simulated({
        status: "already_coast",
        stopNowSuccessRate: 0.95,
        stopNowTone: "green",
      }),
      simulatedAnswer: "today",
    });
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText("Already there ✓")).toBeInTheDocument();
  });

  it("when stopping today fails only in the Simulation, says the year", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "stopTodayFails", age: 48 },
      when: when(48),
      simulated: simulated({ coastFireAge: 48 }),
      simulatedAnswer: when(48),
    });
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText("2028 (Alex 48, Sam 45)").className).toContain(
      "text-amber-800",
    );
  });

  it("prints a stop-now rate below the bar rounded down, never as the bar", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "age", age: 55, sustainable },
      when: when(55),
      simulated: simulated({ stopNowSuccessRate: 0.896 }),
      simulatedAnswer: when(55),
    });
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText(/89% simulated/)).toBeInTheDocument();
  });

  it("a retiree whose plan fails simulated says so in the detail line", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "notReachable", why: "simulatedFails" },
      when: null,
      simulated: simulated({
        status: "unreachable",
        coastFireAge: null,
        retired: true,
      }),
      simulatedAnswer: "retiredPlanFails",
    });
    render(<CoastFireCard input={baseInput} />);
    expect(
      screen.getByText(
        "Fixed-return plan says reachable but simulated outcomes fail.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Retired, success rate:/)).toBeInTheDocument();
    expect(screen.getByText("— plan doesn't pass")).toBeInTheDocument();
  });

  it("shows no tick or green rate where the answer isn't passing, whatever the rate", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "age", age: 55, sustainable },
      when: when(55),
      simulated: simulated({
        stopNowSuccessRate: 0.95,
        stopNowTone: "amber",
      }),
      simulatedAnswer: when(55),
    });
    render(<CoastFireCard input={baseInput} />);
    expect(screen.getByText(/95% simulated/)).not.toHaveClass("text-green-700");
    expect(screen.queryByText(/— needs/)).toBeNull();
    expect(
      screen.getByText("95% simulated").parentElement,
    ).not.toHaveTextContent("✓");
  });

  it("a retiree whose plan passes reads so, with no stopping or today", () => {
    readingIs({
      leads: "simulated",
      verdict: { kind: "retiredPlanHolds", sustainable },
      when: null,
      simulated: simulated({
        status: "already_coast",
        retired: true,
        stopNowSuccessRate: 0.93,
        stopNowTone: "green",
      }),
      simulatedAnswer: "retiredPlanHolds",
    });
    render(<CoastFireCard input={baseInput} />);
    expect(
      screen.getByText("Already retired: the plan passes ✓"),
    ).toBeInTheDocument();
    expect(screen.getByText(/Retired, success rate:/)).toBeInTheDocument();
    expect(screen.queryByText(/Stopping today|Already there ✓/)).toBeNull();
  });

  describe("before the Coast FIRE run", () => {
    it("says the simulated answer hasn't run and offers Run, which starts the shared run", () => {
      readingIs();
      const onRunSimulation = vi.fn();
      render(
        <CoastFireCard input={baseInput} onRunSimulation={onRunSimulation} />,
      );
      expect(screen.getByText(/not run yet/)).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Run" }));
      expect(onRunSimulation).toHaveBeenCalledTimes(1);
    });

    it("offers no Run while the run is in progress", () => {
      readingIs();
      render(
        <CoastFireCard
          input={baseInput}
          onRunSimulation={() => {}}
          run={{
            error: null,
            isLoading: true,
            isFetching: true,
            refetch: vi.fn(),
          }}
        />,
      );
      expect(screen.getByText("Running simulations...")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
    });

    it("says a run that failed did, and Retry runs it again", () => {
      readingIs();
      const refetch = vi.fn();
      render(
        <CoastFireCard
          input={baseInput}
          onRunSimulation={() => {}}
          run={{
            error: new Error("network error"),
            isLoading: false,
            isFetching: false,
            refetch,
          }}
        />,
      );
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't load the Coast FIRE Simulation. Try again.",
      );
      expect(screen.queryByText(/not run yet/)).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(refetch).toHaveBeenCalledTimes(1);
    });

    it("says why there's no simulated answer when the Simulation can't run", () => {
      readingIs({ simulated: { absent: "notConfigured", why: "no_presets" } });
      render(<CoastFireCard input={baseInput} onRunSimulation={() => {}} />);
      expect(screen.getByText(/No simulation preset/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
    });

    it("offers no Run where the card has no run to start (the Baseline-only hero)", () => {
      readingIs();
      render(<CoastFireCard input={baseInput} />);
      expect(screen.queryByRole("button", { name: "Run" })).toBeNull();
      expect(screen.queryByText(/not run yet/)).toBeNull();
    });
  });
});
