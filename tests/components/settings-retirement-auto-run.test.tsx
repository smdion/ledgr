/**
 * Settings → Retirement names the three automatic runs by what they run, and
 * the Retirement page follows each switch for everyone: an admin's is saved
 * for the household, anyone else's stays in their own browser.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { DEFAULT_SIMULATION } from "@/lib/constants";
import {
  SK_RETIREMENT_COASTFIRE_SIMULATION_AUTOLOAD,
  SK_RETIREMENT_MC_AUTOLOAD,
  SK_RETIREMENT_SIMULATION_AUTOLOAD,
} from "@/lib/constants/settings-keys";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { RetirementSettings } from "@/components/settings/general";
import { useProjectionFormState } from "@/components/retirement-projection/use-projection-form-state";
import { useProjectionQueries } from "@/components/retirement-projection/use-projection-queries";

const ADMIN: AppUser = { role: "admin" };
const UPSERT = "settings.appSettings.upsert";

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
  holdMutation(UPSERT);
  setQuery("settings.appSettings.list", []);
});

describe("Settings → Retirement, Run automatically", () => {
  it("names the heading and the three switches by what they run", () => {
    renderWithApp(<RetirementSettings />, ADMIN);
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
    renderWithApp(<RetirementSettings />, ADMIN);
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

/** What the Retirement page runs on its own, as its queries read it. */
function RetirementPageRuns() {
  const page = useProjectionQueries(useProjectionFormState(), {
    dollarMode: "real",
  });
  const runs = [
    page.autoloadEnabled && "The projection",
    page.mcAutoloadEnabled && "The Simulation",
    page.coastFireSimulationAutoloadEnabled && "The Coast FIRE Simulation",
  ];
  return <output>{runs.filter(Boolean).join(", ")}</output>;
}

const renderBoth = (user: AppUser) =>
  renderWithApp(
    <>
      <RetirementSettings />
      <RetirementPageRuns />
    </>,
    user,
  );
const pageRuns = () => screen.getByRole("status").textContent;

describe("the Retirement page follows the switches", () => {
  // A browser's choice outlasts a test, so each case flips its own switch and flips it back.
  const SWITCHES = [
    [
      "The projection",
      SK_RETIREMENT_SIMULATION_AUTOLOAD,
      false,
      "The Simulation",
    ],
    ["The Simulation", SK_RETIREMENT_MC_AUTOLOAD, false, "The projection"],
    [
      "The Coast FIRE Simulation",
      SK_RETIREMENT_COASTFIRE_SIMULATION_AUTOLOAD,
      true,
      "The projection, The Simulation, The Coast FIRE Simulation",
    ],
  ] as const;

  it.each<[string, AppUser]>([
    ["a viewer", { role: "viewer" }],
    ["a permission holder", { role: "viewer", permissions: ["scenario"] }],
  ])("%s's switch stays in their browser, with no save", (_who, user) => {
    for (const [name, key, flipped, runs] of SWITCHES) {
      const first = renderBoth(user);
      expect(pageRuns()).toBe("The projection, The Simulation");
      fireEvent.click(screen.getByRole("switch", { name }));
      expect(pageRuns()).toBe(runs);
      expect(localStorage.getItem(`view:${key}`)).toBe(String(flipped));
      first.unmount();

      const again = renderBoth(user);
      expect(pageRuns()).toBe(runs);
      fireEvent.click(screen.getByRole("switch", { name }));
      again.unmount();
    }
    expect(mutationCalls(UPSERT)).toEqual([]);
  });

  it.each(SWITCHES)(
    "an admin's switch for %s is saved for the household",
    (name, key, flipped, runs) => {
      renderBoth(ADMIN);
      fireEvent.click(screen.getByRole("switch", { name }));
      expect(mutationCalls(UPSERT)).toEqual([{ key, value: flipped }]);
      expect(localStorage.getItem(`view:${key}`)).toBeNull();

      // The page reads the saved value.
      setQuery("settings.appSettings.list", [{ key, value: flipped }]);
      renderWithApp(<RetirementPageRuns />, ADMIN);
      expect(screen.getAllByRole("status").at(-1)?.textContent).toBe(runs);
    },
  );
});
