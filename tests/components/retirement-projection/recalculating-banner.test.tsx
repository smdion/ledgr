/**
 * The Recalculating banner says what runs: the Simulation's trials, or a Coast FIRE run with the
 * stop it checks and, in the age search, its step of about how many.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { RecalculatingBanner } from "@/components/retirement-projection/projection-card/recalculating-banner";
import { simulationProgressText } from "@/lib/config/display-labels/coast-fire-run";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";

/** A fictional plan's year and age label: Alex is 42 in 2026. */
const when = (age: number) => `${age - 42 + 2026} (Alex, ${age})`;

describe("the banner's run words", () => {
  it("names the search's age and its step of about how many, with the run's own trials", () => {
    expect(
      simulationProgressText(
        { done: 320, total: 500, step: { age: 52, step: 3, steps: 7 } },
        when,
      ),
    ).toBe(
      "Coast FIRE: checking 2036 (Alex, 52), step 3 of about 7… 320 / 500 trials (64%)",
    );
  });

  it("never says a step past its estimate: an age already checked makes the estimate low", () => {
    expect(
      simulationProgressText(
        { done: 0, total: 1000, step: { age: 50, step: 8, steps: 7 } },
        when,
      ),
    ).toMatch(/step 8 of about 8…/);
  });

  it("names the one age Today or an age check runs, with no step", () => {
    expect(
      simulationProgressText(
        { done: 250, total: 1000, step: { age: 42, step: 1, steps: 1 } },
        when,
      ),
    ).toBe("Coast FIRE: checking 2026 (Alex, 42)… 250 / 1,000 trials (25%)");
  });

  it("keeps the Simulation's own words for the page's run", () => {
    expect(simulationProgressText({ done: 100, total: 500 }, when)).toBe(
      "Running simulation… 100 / 500 trials (20%)",
    );
  });
});

describe("RecalculatingBanner", () => {
  it("shows the search's step while the Coast FIRE search runs", () => {
    const idle = { isFetching: false, data: null };
    const state = {
      engineQuery: idle,
      mcPrefetchQuery: idle,
      mcQuery: idle,
      coastFireRunFetching: true,
      coastFireProbeLoading: false,
      isRerunning: false,
      simulationProgressQuery: idle,
      simulationPrefetchProgressQuery: idle,
      coastFireSimulationProgressQuery: {
        data: { done: 640, total: 1000, step: { age: 52, step: 3, steps: 7 } },
      },
      coastFireProbeProgressQuery: idle,
      ageLabel: when,
      // eslint-disable-next-line no-restricted-syntax -- the banner reads only these fields of the page state
    } as unknown as ProjectionState;
    render(<RecalculatingBanner state={state} />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Coast FIRE: checking 2036 (Alex, 52), step 3 of about 7… 640 / 1,000 trials (64%)",
    );
  });
});
