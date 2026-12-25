import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { queryCalls, resetTrpcMock, setQuery } from "./trpc-mock";

/** The active profiles and the latest snapshot. */
const latest = { selection: {} };

// The stress test panel inside PlanHealthCard calls
// trpc.projection.computeStressTest.useQuery directly.
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { PlanHealthCard } from "@/components/retirement/plan-health";

afterEach(() => {
  resetTrpcMock();
});

describe("PlanHealthCard's assumption callouts", () => {
  it("flags growth and low inflation for a household with no stored raise", () => {
    render(
      <PlanHealthCard
        projectionInput={latest}
        planHealth={{
          accumulationOrder: [],
          currentAge: 40,
          currentStockAllocationPercent: null,
          growthAboveShipped: {
            age: 51,
            rate: 0.07,
            shipped: 0.069,
            sourceName: "A Published Table",
          },
          growingPay: [],
        }}
        inflationRate={0.02}
      />,
    );
    expect(screen.getByText(/fixed growth rate at age 51/)).toBeInTheDocument();
    expect(screen.getByText(/inflation assumption \(2\.0%\)/)).toBeVisible();
  });

  it("flags the raise of the person it belongs to, not the household person's", () => {
    render(
      <PlanHealthCard
        projectionInput={latest}
        inflationRate={0.03}
        planHealth={{
          accumulationOrder: [],
          currentAge: 40,
          currentStockAllocationPercent: null,
          growthAboveShipped: null,
          growingPay: [
            { name: "Alex", rate: 0.03 },
            { name: "Sam", rate: 0.06 },
          ],
        }}
      />,
    );
    expect(
      screen.getByText(/Sam's salary growth of 6\.00% a year is 2\.91% a year/),
    ).toBeVisible();
    expect(screen.queryByText(/Alex's salary growth/)).toBeNull();
  });
});

describe("PlanHealthCard's starting-point strategy", () => {
  // A 30-year horizon gets Guyton-Klinger as its starting point.
  const cases = [
    ["fixed", true],
    ["guyton_klinger", false],
  ] as const;
  it.each(cases)("running %s, shown: %s", (running, shown) => {
    render(
      <PlanHealthCard
        projectionInput={latest}
        retirementHorizonYears={30}
        runningStrategy={running}
      />,
    );
    const callout = screen.queryByText("A common starting point:");
    expect(Boolean(callout)).toBe(shown);
  });
});

describe("PlanHealthCard's stress test", () => {
  it("shows the stress test table when the card has no callouts", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    render(<PlanHealthCard projectionInput={latest} />);
    expect(screen.queryByRole("note")).toBeNull();
    expect(
      screen.getByRole("table", { name: "Stress test parameter comparison" }),
    ).toBeVisible();
    expect(screen.getByText("Weak markets")).toBeVisible();
  });

  it("shows what the stress test's projection left out", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [],
      retirementAge: 65,
      notes: ["A stress test note"],
    });
    render(
      <PlanHealthCard retirementHorizonYears={30} projectionInput={latest} />,
    );
    expect(screen.getByText("A stress test note")).toBeInTheDocument();
  });

  it("runs on the profiles and snapshot the page shows", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    const viewed = { selection: { retirement: 5, salary: 3 }, snapshotId: 9 };
    render(
      <PlanHealthCard retirementHorizonYears={30} projectionInput={viewed} />,
    );
    expect(queryCalls("projection.computeStressTest")).toEqual([viewed]);
  });

  it("shows the projection's own return: its return table's range", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    render(
      <PlanHealthCard
        retirementHorizonYears={30}
        projectionInput={latest}
        returnRates={[
          { age: 40, rate: 0.07 },
          { age: 66, rate: 0.05 },
        ]}
        inflationRate={0.03}
      />,
    );
    const row = screen.getByText("Your projection").closest("tr");
    expect(row).toHaveTextContent("5.0%–7.0%");
  });

  it("shows each stress row's growth rate as the plan's table moved by 2 points", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    render(
      <PlanHealthCard
        retirementHorizonYears={30}
        projectionInput={latest}
        returnRates={[
          { age: 40, rate: 0.07 },
          { age: 66, rate: 0.05 },
        ]}
        inflationRate={0.03}
      />,
    );
    const row = (name: string) => screen.getByText(name).closest("tr");
    expect(row("Weak markets")).toHaveTextContent("3.0%–5.0%");
    expect(row("Strong markets")).toHaveTextContent("7.0%–9.0%");
    expect(
      screen.queryByText(/Conservative|Long-run baseline|Optimistic/),
    ).toBe(null);
  });

  it("shows the projection's nest egg from the stress test's own plan row", () => {
    setQuery("projection.computeStressTest", {
      plan: { nestEggToday: 812_000, firstYearRate: null },
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    const viewed = { selection: { retirement: 5 }, snapshotId: 9 };
    render(
      <PlanHealthCard
        retirementHorizonYears={30}
        projectionInput={viewed}
        returnRates={[{ age: 40, rate: 0.07 }]}
        inflationRate={0.03}
      />,
    );
    const row = screen.getByText("Your projection").closest("tr");
    expect(row).toHaveTextContent("$812,000");
    // One run path: the plan row never reads a second query.
    expect(queryCalls("projection.readings.getNestEgg")).toEqual([]);
    expect(queryCalls("projection.readings.getPlanSettings")).toEqual([]);
  });

  it("shows each scenario's nest egg in today's dollars, and a missing one as missing", () => {
    setQuery("projection.computeStressTest", {
      scenarios: [
        { key: "weak", nestEggToday: 640_000 },
        { key: "strong", nestEggToday: null },
      ],
      retirementAge: 65,
      notes: [],
    });
    render(
      <PlanHealthCard retirementHorizonYears={30} projectionInput={latest} />,
    );
    expect(
      screen.getByRole("columnheader", { name: "Nest egg (today's $)" }),
    ).toBeInTheDocument();
    const row = (name: string) => screen.getByText(name).closest("tr");
    expect(row("Weak markets")).toHaveTextContent("$640,000");
    expect(row("Strong markets")).not.toHaveTextContent("$0");
    expect(row("Strong markets")).toHaveTextContent("—");
  });

  it("shows the first-year rate of each row's own run, the plan's included", () => {
    setQuery("projection.computeStressTest", {
      plan: { nestEggToday: 800_000, firstYearRate: 0.0431 },
      scenarios: [
        { key: "weak", nestEggToday: 640_000, firstYearRate: 0.0512 },
        { key: "strong", nestEggToday: 900_000, firstYearRate: null },
      ],
      retirementAge: 65,
      notes: [],
    });
    render(
      <PlanHealthCard
        retirementHorizonYears={30}
        projectionInput={latest}
        returnRates={[{ age: 40, rate: 0.07 }]}
        inflationRate={0.03}
      />,
    );
    expect(
      screen.getByRole("columnheader", { name: "First-year rate" }),
    ).toBeInTheDocument();
    const row = (name: string) => screen.getByText(name).closest("tr");
    expect(row("Your projection")).toHaveTextContent("4.3%");
    expect(row("Weak markets")).toHaveTextContent("5.1%");
    expect(row("Strong markets")).not.toHaveTextContent("0.0%");
  });

  it("shows a missing nest egg as missing, never $0", () => {
    setQuery("projection.computeStressTest", {
      plan: { nestEggToday: null, firstYearRate: null },
      scenarios: [],
      retirementAge: 65,
      notes: [],
    });
    render(
      <PlanHealthCard
        retirementHorizonYears={30}
        projectionInput={latest}
        returnRates={[{ age: 40, rate: 0.07 }]}
        inflationRate={0.03}
      />,
    );
    const row = screen.getByText("Your projection").closest("tr");
    expect(row).not.toHaveTextContent("$0");
    expect(row).toHaveTextContent("—");
  });
});
