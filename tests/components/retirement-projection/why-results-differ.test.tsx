/** The line under the two results: shown with the Simulation's run, and only then. */
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { WhyResultsDiffer } from "@/components/retirement-projection/why-results-differ";

const NOTE = "Why the two differ.";
/** A view's run and inputs, as far as the line reads them. */
const view = (run: unknown, inputs: unknown) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the line reads
  ({ viewSimulation: { run, inputs } }) as any;

describe("WhyResultsDiffer", () => {
  it("shows the server's line once the Simulation's result shows", () => {
    render(<WhyResultsDiffer {...view({}, { whyResultsDiffer: NOTE })} />);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it.each([
    ["no run yet", null, { whyResultsDiffer: NOTE }],
    ["a view with a run of its own", {}, undefined],
    ["two close rates", {}, { whyResultsDiffer: null }],
  ])("shows nothing: %s", (_, run, inputs) => {
    const { container } = render(<WhyResultsDiffer {...view(run, inputs)} />);
    expect(container).toBeEmptyDOMElement();
  });
});
