/** Where the Retirement page and the printed report show the "Social Security not entered" mark:
 *  under the headline cards and on the cover. Invented people only. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { HeroKpisPanel } from "@/components/retirement-projection/projection-card/hero-panel";
import { ReportCover } from "@/components/retirement-projection/report/report-cover";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";

vi.mock("@/components/retirement-projection/projection-hero-kpis", () => ({
  ProjectionHeroKpis: () => <div>cards</div>,
}));
vi.mock("@/components/retirement-projection/why-results-differ", () => ({
  WhyResultsDiffer: () => null,
}));

const MARK = /^Social Security not entered/;

function hero(socialSecurityPia: string | null) {
  const fields = {
    engineQuery: { isLoading: false },
    enginePerPersonSettings: [{ name: "Alex", socialSecurityPia }],
  };
  // eslint-disable-next-line no-restricted-syntax -- only the fields the panel reads
  const state = fields as unknown as ProjectionState;
  return render(
    <HeroKpisPanel
      reportMode="none"
      engineQuery={state.engineQuery}
      state={state}
    />,
  );
}

describe("the Social Security mark on the retirement answer", () => {
  it("sits under the headline cards until an amount is entered", () => {
    hero(null);
    expect(screen.getByText(MARK)).toBeInTheDocument();
  });

  it("is not there for a typed $0", () => {
    hero("0.00");
    expect(screen.getByText("cards")).toBeInTheDocument();
    expect(screen.queryByText(MARK)).toBeNull();
  });

  it.each([
    ["shows", "Social Security not entered for Sam", 1],
    ["leaves out", null, 0],
  ] as const)("the report's cover %s it", (_case, mark, count) => {
    render(
      <ReportCover
        peopleNames={["Alex", "Sam"]}
        generatedAt={new Date("2026-12-15T12:00:00Z")}
        verdict={{ onTrack: true, headline: "On track" }}
        socialSecurityMark={mark}
      />,
    );
    expect(screen.getByText("On track")).toBeInTheDocument();
    expect(screen.queryAllByText(MARK)).toHaveLength(count);
  });
});
