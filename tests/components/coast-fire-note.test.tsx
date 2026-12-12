import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";

// The Contributions page's Coast FIRE note shows the Coast FIRE reading's sentence through the
// shared tRPC mock; tests/pure/retirement/coast-fire-reading.test.ts covers the sentence itself.
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({ input: {}, ready: true }),
}));

import { CoastFireNote } from "@/components/contributions/coast-fire-note";

afterEach(() => {
  resetTrpcMock();
});

const SENTENCE =
  "Stopping today fails in the Simulation; contributions could stop in 2028 (Alex, 48)";

describe("CoastFireNote", () => {
  it("says the reading's sentence and its notes, each once", () => {
    setQuery("projection.readings.getCoastFire", {
      sentence: SENTENCE,
      notes: ["A Coast FIRE note"],
    });
    render(<CoastFireNote shownBelow={["A note the page shows"]} />);
    expect(screen.getByText(SENTENCE, { exact: false })).toBeInTheDocument();
    expect(screen.getAllByText("A Coast FIRE note")).toHaveLength(1);
  });

  it("leaves out a note the page shows itself", () => {
    setQuery("projection.readings.getCoastFire", {
      sentence: SENTENCE,
      notes: ["A note the page shows"],
    });
    render(<CoastFireNote shownBelow={["A note the page shows"]} />);
    expect(screen.queryByText("A note the page shows")).toBeNull();
  });

  it("shows nothing without an answer", () => {
    setQuery("projection.readings.getCoastFire", { sentence: "", notes: [] });
    const { container } = render(<CoastFireNote />);
    expect(container).toBeEmptyDOMElement();
  });
});
