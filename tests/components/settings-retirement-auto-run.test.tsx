/**
 * Settings → Retirement names the three automatic runs by what they run.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DEFAULT_SIMULATION } from "@/lib/constants";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { RetirementSettings } from "@/components/settings/general";

describe("Settings → Retirement, Run automatically", () => {
  it("names the heading and the three switches by what they run", () => {
    render(<RetirementSettings />);
    expect(screen.getByText("Run automatically")).toBeInTheDocument();
    for (const name of [
      "The projection",
      "The Simulation",
      "The Coast FIRE Simulation",
    ])
      expect(screen.getByRole("switch", { name })).toBeInTheDocument();
    expect(screen.queryByText(/auto-load|prefetch/i)).not.toBeInTheDocument();
  });

  it("says what each one does", () => {
    render(<RetirementSettings />);
    expect(
      screen.getByText(/Runs when you open Retirement or change something/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        `${DEFAULT_SIMULATION.numTrials.toLocaleString()} random futures (the Trials setting on Retirement), run after the projection. Off: you start it yourself.`,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Off: it runs when you pick As early as possible, or press Run\./,
      ),
    ).toBeInTheDocument();
  });
});
