import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";
import { BrokerageGoalsSection } from "@/app/(dashboard)/brokerage/brokerage-goals";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
  setQueryState,
  utilsCalledPaths,
} from "../trpc-mock";

// Smoke test for BrokerageGoalsSection — covers the loading state, the
// mutation path (create goal), and the gate: viewers should not see
// Edit/Delete/Add controls, admins should.

let mockRole: "admin" | "viewer" = "admin";

vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
}));

// HelpTip renders a Radix Tooltip, which needs a TooltipProvider ancestor
// this component doesn't supply on its own. Stub it out like other tests do.
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));

const mockGoals = [
  {
    id: 1,
    name: "New Car",
    targetAmount: 30000,
    targetYear: 2028,
    priority: 0,
    isActive: true,
    notes: null,
  },
];

describe("BrokerageGoalsSection", () => {
  beforeEach(() => {
    resetTrpcMock();
    // Only createGoal settles (and runs its onSuccess), as before.
    holdMutation("brokerage.updateGoal");
    holdMutation("brokerage.deleteGoal");
    mockRole = "admin";
    setQuery("brokerage.listGoals", mockGoals);
  });

  it("renders a loading skeleton while goals are loading", () => {
    setQueryState("brokerage.listGoals", { isLoading: true });
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });
    expect(screen.getByText("Long-Term Goals")).toBeInTheDocument();
  });

  it("renders without crashing and shows existing goals", () => {
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });
    expect(screen.getByText("New Car")).toBeInTheDocument();
    expect(screen.getAllByText("$30,000.00").length).toBeGreaterThan(0);
    expect(screen.getByText("Total Commitments")).toBeInTheDocument();
  });

  it("shows the empty state when there are no goals and the create form is closed", () => {
    setQuery("brokerage.listGoals", []);
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });
    expect(
      screen.getByText(
        "No long-term goals yet. Add a goal to start tracking brokerage-funded purchases.",
      ),
    ).toBeInTheDocument();
  });

  it("admin: shows Edit/Delete controls and the Add Goal button (permission-gated)", () => {
    mockRole = "admin";
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });
    expect(screen.getByText("Edit")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
    expect(screen.getByText("+ Add Long-Term Goal")).toBeInTheDocument();
  });

  it("viewer: hides Edit/Delete controls and the Add Goal button (permission-gated)", () => {
    mockRole = "viewer";
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
    expect(screen.queryByText("+ Add Long-Term Goal")).toBeNull();
  });

  it("submits a new goal through the createGoal mutation", () => {
    renderWithApp(<BrokerageGoalsSection />, { role: mockRole });

    fireEvent.click(screen.getByText("+ Add Long-Term Goal"));

    fireEvent.change(screen.getByPlaceholderText("Goal name (e.g., New Car)"), {
      target: { value: "Kitchen Remodel" },
    });
    fireEvent.change(screen.getByPlaceholderText("Target amount"), {
      target: { value: "50000" },
    });
    fireEvent.change(screen.getByPlaceholderText("Target year"), {
      target: { value: "2030" },
    });

    fireEvent.click(screen.getByText("Create Goal"));

    expect(mutationCalls("brokerage.createGoal")).toContainEqual(
      expect.objectContaining({
        name: "Kitchen Remodel",
        targetAmount: "50000",
        targetYear: 2030,
      }),
    );
    // The plan reads the goals.
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });
});
