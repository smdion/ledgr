/** The profile tab's Growth rate section feeds the Fixed-return plan, and the Simulation too only
 *  while the household centres it on the table. Invented rates only. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { GlidePathSection } from "@/components/retirement/sections/glide-path";
import { FIXED_RETURN_PLAN } from "@/lib/config/display-labels/retirement-projection";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => <span>{text}</span>,
}));

const summary = {
  currentRate: 0.08,
  retirementRate: 0.055,
  postRetirementRate: 0.055,
  avgAccumulation: 0.07,
  schedule: [
    { age: 40, rate: 0.08 },
    { age: 65, rate: 0.055 },
  ],
};

describe("GlidePathSection's run badge", () => {
  it("names the Fixed-return plan alone, or with the Simulation when it is centred", () => {
    const view = render(
      <GlidePathSection
        returnRateSummary={summary}
        simulationCentred={false}
      />,
    );
    expect(screen.getByText(FIXED_RETURN_PLAN)).toBeTruthy();
    view.rerender(
      <GlidePathSection returnRateSummary={summary} simulationCentred />,
    );
    expect(screen.getByText(`${FIXED_RETURN_PLAN} + Simulation`)).toBeTruthy();
  });
});
