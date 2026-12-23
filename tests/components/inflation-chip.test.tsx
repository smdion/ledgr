/** The Profile panel's Inflation chip: a stored rate past the engine's limits shows as stored,
 *  with the note that the plan runs the limit, as Profiles → Retirement does. Invented data. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { InflationChip } from "@/components/retirement/sections/inflation-chip";
import { makeSettings } from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

const note =
  "Inflation of 25% is outside what the projection runs, so it runs 20%.";

function show(held: boolean) {
  render(
    <InflationChip
      settings={makeSettings({
        annualInflation: held ? "0.2" : "0.03",
        ...(held ? { inflationHeld: { stored: "0.25", notes: [note] } } : {}),
      })}
      upsertSettings={{ mutate: vi.fn() }}
      editable={false}
    />,
  );
}

describe("InflationChip", () => {
  it("shows a held rate as stored, with its note", () => {
    show(true);
    expect(screen.getByText("25.00%")).toBeInTheDocument();
    expect(screen.getByText(note)).toBeInTheDocument();
  });

  it("shows no note for a rate inside the limits", () => {
    show(false);
    expect(screen.getByText("3.00%")).toBeInTheDocument();
    expect(screen.queryByText(note)).toBeNull();
  });
});
