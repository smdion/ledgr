import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SimulationSettings } from "@/components/retirement-projection/projection-card/simulation-settings";
import { UnreadableRunSettingsNote } from "@/components/retirement-projection/projection-card/trials-select";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";
import { renderWithApp, type AppUser } from "../../helpers/render-with-app";

let user: AppUser = { role: "viewer" };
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
  return renderWithApp(<SimulationSettings state={state} />, user);
}

describe("SimulationSettings: Trials and Tax Mode, saved for the household", () => {
  beforeEach(() => {
    mutate.mockReset();
    user = { role: "admin" };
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

  it("says a count above the default takes a few minutes", () => {
    renderWith();
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      "500",
      "1,000",
      "2,500 (takes a few minutes)",
      "5,000 (takes a few minutes)",
    ]);
  });

  it("a viewer sees the values read-only", () => {
    user = { role: "viewer" };
    renderWith();
    const trials = screen.getByLabelText("Trials");
    expect(trials).toBeDisabled();
    expect(trials).toHaveAttribute(
      "title",
      "Saved for the household. Only an admin can change it.",
    );
    expect(screen.getByText("Simple").closest("button")).toBeDisabled();
    fireEvent.click(screen.getByText("Simple"));
    expect(mutate).not.toHaveBeenCalled();
  });

  it("names a saved value this version can't read", () => {
    // Its own note, apart from the box, so it shows with Adjust closed.
    render(
      <UnreadableRunSettingsNote
        runSettings={{
          numTrials: 1000,
          taxMode: "simple",
          unreadable: ["numTrials"],
        }}
      />,
    );
    expect(
      screen.getByText(
        "This version can't read the saved Trials, so every Simulation uses the default until you pick one.",
      ),
    ).toBeInTheDocument();
  });
});
