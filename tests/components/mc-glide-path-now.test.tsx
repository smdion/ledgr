/**
 * Simulation glide path table: "now" marks the one row the current age
 * falls under, not every row from the current age to the next row's age.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { GlidePathTable } from "@/components/retirement-projection/simulation/mc-glide-path";
import type { SimulationInputs } from "@/components/retirement-projection/simulation/mc-simulation-types";

function renderTable(currentAge: number) {
  // The table reads only these three fields of the response.
  const partial = {
    currentAge,
    assetClasses: [{ id: 1, name: "Stocks" }],
    glidePath: [20, 30, 40, 50, 60].map((age) => ({
      age,
      allocations: { 1: 1 },
    })),
  };
  // eslint-disable-next-line no-restricted-syntax -- partial fixture of a large response type
  const inputs = partial as unknown as SimulationInputs;
  render(
    <GlidePathTable
      draftGlidePath={[]}
      editingGlidePath={false}
      inputs={inputs}
      setDraftGlidePath={() => {}}
    />,
  );
  return screen.queryAllByText("now");
}

describe("GlidePathTable now marker", () => {
  it("marks one row for an age between two rows", () => {
    expect(renderTable(35)).toHaveLength(1);
  });

  it("marks the row at or below the age", () => {
    renderTable(35);
    expect(screen.getByText("30").closest("tr")?.textContent).toContain("now");
    expect(screen.getByText("40").closest("tr")?.textContent).not.toContain(
      "now",
    );
  });

  it("marks the first row for an age below every row", () => {
    expect(renderTable(15)).toHaveLength(1);
  });
});
