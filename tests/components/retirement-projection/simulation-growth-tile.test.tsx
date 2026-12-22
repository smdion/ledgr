/**
 * The Simulation strip's growth tile leads with the rate a typical run compounds at, read from
 * the run's inputs (`blendedMedianRate`); the yearly average (`blendedReturn`) is in its tip.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SimulationRateTiles } from "@/components/retirement-projection/simulation/mc-summary-tiles";
import { BLENDED_RETURN_TILE } from "@/lib/config/display-labels/simulation";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text, lines }: { text?: string; lines?: string[] }) => (
    <span data-testid="help-tip" title={text ?? (lines ?? []).join(" ")} />
  ),
}));

/** The Simulation's inputs, as far as the rate tiles read them. */
const inputs = {
  blendedReturn: 0.0895,
  blendedMedianRate: 0.0812,
  lifetimeMedianRate: 0.0701,
  blendedVol: 0.15,
};

describe("the Simulation's growth tile", () => {
  it("shows the compounding rate, with the yearly average in its tip", () => {
    render(
      <SimulationRateTiles
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the tiles read
        si={inputs as any}
        mixLines={["100% US Stock"]}
        rate={null}
        anchors={false}
        lastYear={undefined}
      />,
    );
    const caption = screen.getByText(BLENDED_RETURN_TILE.caption);
    const tile = caption.parentElement!;
    expect(tile.textContent).toContain("8.12%");
    expect(tile.textContent).not.toContain("8.95%");
    const tip = tile
      .querySelector("[data-testid=help-tip]")!
      .getAttribute("title")!;
    expect(tip).toContain("8.95%");
    expect(tip).toContain("100% US Stock");
  });
});
