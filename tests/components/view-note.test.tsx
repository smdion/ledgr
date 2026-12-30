/** The line of a page that doesn't follow the header's View buttons: only while one is pressed. */
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { ScenarioProvider, useScenario } from "@/lib/context/scenario-context";

function ViewButtons() {
  const { setViewMode } = useScenario();
  return (["projected", "blended", "ytd"] as const).map((mode) => (
    <button key={mode} onClick={() => setViewMode(mode)}>
      {mode}
    </button>
  ));
}

describe("ViewNote", () => {
  it("shows its line in Year-end and YTD, and nothing in Projected", () => {
    render(
      <ScenarioProvider>
        <ViewButtons />
        <ViewNote text={VIEW_NOTES.monthly} />
      </ScenarioProvider>,
    );
    expect(screen.queryByText(VIEW_NOTES.monthly)).toBeNull();
    for (const mode of ["blended", "ytd"]) {
      fireEvent.click(screen.getByText(mode));
      expect(screen.getByText(VIEW_NOTES.monthly)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByText("projected"));
    expect(screen.queryByText(VIEW_NOTES.monthly)).toBeNull();
  });
});
