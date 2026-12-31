import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

let projection: unknown;
vi.mock("@/lib/hooks/use-dashboard-projection", () => ({
  useDashboardProjection: () => ({ data: projection }),
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" }),
}));
vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => (
    <span data-testid="tip">{text}</span>
  ),
}));

import { PlanPaceLine } from "@/components/dashboard/plan-pace-line";

const plan = (
  planYearSaving: { yearly: number; until: number } | null,
  year = 2026,
) => ({
  result: {
    projectionByYear: [
      { year, phase: "accumulation", annualizedReturnRate: 0.1 },
    ],
  },
  planYearSaving,
});

function show(day: string, actual = 150_000) {
  return render(
    <PlanPaceLine
      actual={actual}
      day={day}
      lastFinalized={{ year: 2025, balance: 100_000 }}
    />,
  );
}

beforeEach(() => {
  projection = plan({ yearly: 12_000, until: 1 });
});

describe("PlanPaceLine", () => {
  // The whole year at 10%: 110,000, and 12,000 grown half a year,
  // 12,000 × √1.1 = 12,585.71. 122,585.71, so 150,000 is 27,414 ahead.
  it("on December 31 counts the whole year's growth and contributions", () => {
    show("2026-12-31");
    expect(screen.getByText(/\$122,586/)).toBeInTheDocument();
    expect(screen.getByText(/\$27,414 ahead/)).toBeInTheDocument();
    expect(screen.getByTestId("tip").textContent).toContain(
      "grows it at 10.0% a year",
    );
    expect(screen.getByTestId("tip").textContent).toContain(
      "$12,000 a year you plan to contribute",
    );
  });

  it("says it uses today's active profiles for the whole year", () => {
    show("2026-06-30");
    expect(screen.getByTestId("tip").textContent).toContain(
      "It uses today's active profiles for the whole year, so a profile switch, a raise or a job that starts or ends partway through isn't split.",
    );
  });

  it("stops adding contributions when the last one retires", () => {
    projection = plan({ yearly: 12_000, until: 0.5 });
    show("2026-12-31");
    // 6,000, paid in on average a quarter into the year: × 1.1^0.75 = 6,444.60.
    expect(screen.getByText(/\$116,445/)).toBeInTheDocument();
    expect(screen.getByTestId("tip").textContent).toContain("until you retire");
  });

  it("shows nothing once retired, or when the plan starts in another year", () => {
    projection = plan(null);
    expect(show("2026-12-31").container).toBeEmptyDOMElement();
    projection = plan({ yearly: 12_000, until: 1 }, 2027);
    expect(show("2027-01-01").container).toBeEmptyDOMElement();
  });
});
