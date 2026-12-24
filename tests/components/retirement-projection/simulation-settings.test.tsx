import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SimulationSettings } from "@/components/retirement-projection/projection-card/simulation-settings";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";

const user = vi.hoisted(() => ({
  current: { permissions: [] as string[], role: "viewer" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({
    id: "u",
    name: "Robin",
    email: "r@example.test",
    ...user.current,
  }),
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const mutate = vi.fn();
function renderWith(runSettings: Partial<ProjectionState["runSettings"]> = {}) {
  const fields = {
    runSettings: {
      numTrials: 500,
      taxMode: "advanced",
      unreadable: [],
      ...runSettings,
    },
    updateSimulationRunSettings: { mutate },
    setShowMethodology: vi.fn(),
  };
  // eslint-disable-next-line no-restricted-syntax -- the control reads only these fields of the page's state
  const state = fields as unknown as ProjectionState;
  return render(<SimulationSettings state={state} />);
}

describe("SimulationSettings: Trials and Tax Mode, saved for the household", () => {
  beforeEach(() => {
    mutate.mockReset();
    user.current = { permissions: ["scenario"], role: "viewer" };
  });

  it("shows the saved pair and saves a pick, one field at a time", () => {
    renderWith({ numTrials: 2500, taxMode: "simple" });
    const trials = screen.getByLabelText("Trials");
    expect(trials).toHaveValue("2500");
    fireEvent.change(trials, { target: { value: "1000" } });
    expect(mutate).toHaveBeenCalledWith({ numTrials: 1000 });
    fireEvent.click(screen.getByText("Advanced"));
    expect(mutate).toHaveBeenLastCalledWith({ taxMode: "advanced" });
  });

  it("a viewer without the Plan permission sees the values read-only", () => {
    user.current = { permissions: [], role: "viewer" };
    renderWith();
    const trials = screen.getByLabelText("Trials");
    expect(trials).toBeDisabled();
    expect(trials).toHaveAttribute(
      "title",
      "Saved for the household. Changing it needs the Plan permission.",
    );
    expect(screen.getByText("Simple").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByText("Simple"));
    expect(mutate).not.toHaveBeenCalled();
  });

  it("names a saved value this version can't read", () => {
    renderWith({ unreadable: ["numTrials"] });
    expect(
      screen.getByText(
        "This version can't read the saved Trials, so every Simulation uses the default until you pick one.",
      ),
    ).toBeInTheDocument();
  });
});
