/**
 * The Simulation Assumptions panel offers its three edits (asset classes, the
 * inflation spread, the return clamp) only to someone whose save the server
 * accepts: each is behind the `scenario` permission.
 */
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProjectionSlidePanels } from "@/components/retirement-projection/projection-card/slide-panels";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";
import { renderWithApp, type AppUser } from "../../helpers/render-with-app";

const summary = { p10: 1, p25: 2, median: 3, p75: 4, p90: 5 };

/** The open panel's state: a finished run at custom clamp bounds. */
function panelState() {
  const saves = {
    updateAssetClassOverrides: { mutate: vi.fn() },
    updateInflationOverrides: { mutate: vi.fn() },
    updateClampBounds: { mutate: vi.fn() },
  };
  const state = {
    ...saves,
    showAssumptions: true,
    setShowAssumptions: vi.fn(),
    planPeople: [{ name: "Alex", birthYear: 1975 }],
    fanBandRange: "p25-p75",
    mcQuery: {
      data: {
        savedOverrides: { assetClassOverrides: [{ id: 1, stdDev: 0.15 }] },
        simulationInputs: {
          computedAt: null,
          withdrawalStrategy: "fixed",
          guardrails: null,
          currentAge: 45,
          retirementAge: 65,
          endAge: 95,
          startingBalance: 500000,
          annualContributions: 20000,
          annualExpenses: 60000,
          inflationRate: 0.025,
          salary: 150000,
          assetClasses: [
            {
              id: 1,
              name: "US Stock",
              meanReturn: 0.08,
              compoundedReturn: 0.07,
              compoundedWithInflation: 0.096,
              stdDev: 0.15,
            },
          ],
          currentAllocation: { 1: 1 },
          lifetimeMedianRate: 0.06,
          glidePathAges: [45],
          glidePath: [{ age: 45, allocations: { 1: 1 } }],
          preset: "custom",
          presetLabel: "Custom",
          presetDescription: "",
          returns: { source: "history", unusedBecause: null },
          blendedReturn: 0.08,
          blendedMedianRate: 0.075,
          blendedVol: 0.15,
          inflationRisk: { stdDev: 0.01 },
          spendingRaiseRate: 0.03,
          spendingRaiseSet: true,
          taxMode: "simple",
          hasAssetClassOverrides: false,
          classFigures: { published: null, own: [] },
          whyResultsDiffer: null,
          correlations: [],
          correlationSources: { history: "", estimate: false, own: [] },
          returnClampMin: -0.4,
          returnClampMax: 0.6,
        },
        result: {
          numTrials: 200,
          computeTimeMs: 1,
          percentileBands: [{ year: 2026, age: 45 }],
          medianEndBalance: 3,
          worstCase: { p5EndBalance: 0 },
          distributions: {
            terminalBalance: summary,
            sustainableWithdrawalPV: summary,
          },
        },
      },
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
  return { saves, state: state as ProjectionState };
}

function renderPanel(user: AppUser) {
  const { saves, state } = panelState();
  renderWithApp(
    <TooltipProvider>
      <ProjectionSlidePanels state={state} dollarMode="nominal" />
    </TooltipProvider>,
    user,
  );
  return saves;
}

/** The panel's edit buttons: asset classes and clamp ("Edit"), inflation ("edit"). */
const editButtons = () => screen.queryAllByRole("button", { name: /^edit$/i });

describe("Simulation Assumptions' edits follow the scenario permission", () => {
  it.each<[string, AppUser]>([
    ["a viewer", { role: "viewer" }],
    [
      "a viewer with other permissions",
      { role: "viewer", permissions: ["brokerage", "budget"] },
    ],
  ])("%s reads the assumptions with no edit control", (_who, user) => {
    renderPanel(user);
    expect(screen.getByText("Return Clamp Bounds")).toBeInTheDocument();
    expect(editButtons()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it.each<[string, AppUser]>([
    ["a Scenario holder", { role: "viewer", permissions: ["scenario"] }],
    ["an admin", { role: "admin" }],
  ])("%s edits all three, and each saves", (_who, user) => {
    const saves = renderPanel(user);
    expect(editButtons()).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "edit" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(saves.updateInflationOverrides.mutate).toHaveBeenCalledWith({
      stdDev: 0.01,
    });

    // The clamp's Edit comes after the asset classes'.
    fireEvent.click(screen.getAllByRole("button", { name: "Edit" })[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(saves.updateClampBounds.mutate).toHaveBeenCalledWith({
      preset: "custom",
      returnClampMin: -0.4,
      returnClampMax: 0.6,
    });

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(saves.updateAssetClassOverrides.mutate).toHaveBeenCalledWith(null);
  });
});
