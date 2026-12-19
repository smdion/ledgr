/**
 * A linked fund's budget app block on its Savings card. A fund the last sync
 * doesn't list, or whose list couldn't be read, says so, never hides the
 * block as if the fund weren't linked. While the list loads, nothing is
 * claimed.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { FundApiSyncPanel } from "@/components/savings/fund-card-summary";
import type { SyncedFund } from "@/components/savings/goal-target-preview";
import type { RawGoal } from "@/components/savings/types";

const rawGoal: RawGoal = {
  id: 4,
  name: "New Roof",
  monthlyContribution: "640",
  allocationPercent: null,
  isActive: true,
  isEmergencyFund: false,
  targetDate: null,
  targetAmount: "18000",
  targetMode: "fixed",
  parentGoalId: null,
  priority: 2,
  apiCategoryName: "Home: Roof",
  isApiSyncEnabled: true,
};

describe.each(["YNAB", "Actual Budget"])(
  "a linked fund's %s block",
  (serviceLabel) => {
    const renderPanel = (fund: SyncedFund, goal: RawGoal = rawGoal) =>
      render(
        <FundApiSyncPanel
          fund={fund}
          rawGoal={goal}
          serviceLabel={serviceLabel}
        />,
      );

    it("shows a listed fund's figures", () => {
      renderPanel({
        state: "listed",
        figures: { balance: 1200, budgeted: 640, activity: 0, goalTarget: 640 },
      });
      expect(screen.getByText("Home: Roof")).toBeInTheDocument();
      expect(
        screen.getByText(`↓ Balance from ${serviceLabel}`),
      ).toBeInTheDocument();
    });

    it("says a fund the last sync doesn't list isn't in it, never $0", () => {
      const { container } = renderPanel({ state: "notListed" });
      expect(screen.getByText("Home: Roof")).toBeInTheDocument();
      expect(screen.getByText("not in last sync")).toBeInTheDocument();
      expect(container).not.toHaveTextContent("$0");
    });

    it("says the last sync couldn't be read, never 'not in last sync'", () => {
      const { container } = renderPanel({ state: "notRead" });
      expect(screen.getByText("Home: Roof")).toBeInTheDocument();
      expect(screen.getByText("couldn't read")).toBeInTheDocument();
      expect(container).not.toHaveTextContent("not in last sync");
    });

    it("claims nothing while the last sync loads", () => {
      const { container } = renderPanel({ state: "loading" });
      expect(container).toBeEmptyDOMElement();
    });

    it("shows nothing for a fund that isn't linked", () => {
      const { container } = renderPanel(
        { state: "notListed" },
        { ...rawGoal, isApiSyncEnabled: false, apiCategoryName: null },
      );
      expect(container).toBeEmptyDOMElement();
    });
  },
);
