/**
 * The Savings page's push previews read a linked fund's current goal target
 * from the budget app's last sync. A fund whose category that list lacks
 * (gone from the budget app, or never synced) is flagged, never read as $0.
 * While the list still loads, the target is unknown, not missing; a failed
 * read of the list is named as such.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { PushPreviewModal } from "@/components/ui/push-preview-modal";
import {
  settledPushPreview,
  syncedBalancesByFund,
  syncedFund,
  syncedGoalTarget,
  writesMonthlyTarget,
  type SyncedBalances,
} from "@/components/savings/goal-target-preview";

const figures = (goalTarget: number | null) => ({
  balance: 1200,
  budgeted: 100,
  activity: 0,
  goalTarget,
});
const listing = (goalTarget: number | null) =>
  syncedBalancesByFund({
    data: { balances: [{ goalId: 7, ...figures(goalTarget) }] },
    isError: false,
  });

describe("syncedBalancesByFund", () => {
  it("is loading while the last sync's list loads", () => {
    expect(syncedBalancesByFund({ isError: false })).toBe("loading");
  });

  it("is not read when the list's read failed", () => {
    expect(syncedBalancesByFund({ isError: true })).toBe("notRead");
  });

  it("maps each listed fund's figures by its id", () => {
    expect(listing(250)).toEqual(new Map([[7, figures(250)]]));
  });
});

describe("syncedFund", () => {
  it("is loading while the list loads", () => {
    expect(syncedFund("loading", 7)).toEqual({ state: "loading" });
  });

  it("is not read when the list's read failed", () => {
    expect(syncedFund("notRead", 7)).toEqual({ state: "notRead" });
  });

  it("is not listed when the loaded list lacks the fund", () => {
    expect(syncedFund(new Map(), 7)).toEqual({ state: "notListed" });
  });

  it("carries a listed fund's figures", () => {
    expect(syncedFund(listing(250), 7)).toEqual({
      state: "listed",
      figures: figures(250),
    });
  });
});

describe("syncedGoalTarget", () => {
  it("reads a listed category's goal target", () => {
    expect(syncedGoalTarget(syncedFund(listing(250), 7))).toEqual({
      currentYnab: 250,
    });
  });

  it("reads a listed category with no goal as a target of none", () => {
    expect(syncedGoalTarget(syncedFund(listing(null), 7))).toEqual({
      currentYnab: 0,
    });
  });

  it("flags a fund whose category the last sync doesn't list", () => {
    expect(syncedGoalTarget(syncedFund(new Map(), 7))).toEqual({
      currentYnab: 0,
      currentReason: "notListed",
    });
  });

  it("flags a target still loading, never as not listed", () => {
    expect(syncedGoalTarget(syncedFund("loading", 7))).toEqual({
      currentYnab: 0,
      currentReason: "notLoaded",
    });
  });

  it("flags a target whose list wasn't read, never as loading", () => {
    expect(syncedGoalTarget(syncedFund("notRead", 7))).toEqual({
      currentYnab: 0,
      currentReason: "notRead",
    });
  });
});

describe("settledPushPreview: a single fund's preview reads its target once the list loads", () => {
  const draft = {
    name: "Japan Trip",
    field: "Monthly Goal Target",
    newValue: 300,
    ...syncedGoalTarget(syncedFund("loading", 7)),
  };

  it("stays loading while the list loads", () => {
    expect(settledPushPreview([draft], "loading", 7)).toEqual([draft]);
  });

  it("leaves loading once the list's read fails", () => {
    expect(settledPushPreview([draft], "notRead", 7)).toEqual([
      { ...draft, currentReason: "notRead" },
    ]);
  });

  it("reads the listed target once it loads", () => {
    expect(settledPushPreview([draft], listing(250), 7)).toEqual([
      {
        name: "Japan Trip",
        field: "Monthly Goal Target",
        newValue: 300,
        currentYnab: 250,
      },
    ]);
  });

  it("flags the fund once the loaded list lacks it", () => {
    expect(settledPushPreview([draft], new Map(), 7)).toEqual([
      { ...draft, currentReason: "notListed" },
    ]);
  });

  it("leaves a push-all preview as built", () => {
    expect(settledPushPreview([draft], listing(250), undefined)).toEqual([
      draft,
    ]);
  });
});

describe("writesMonthlyTarget: the push-all preview lists every write the push makes", () => {
  const writes = (amount: number, goalTarget?: number | null) =>
    writesMonthlyTarget(
      amount,
      syncedGoalTarget(
        syncedFund(
          goalTarget === undefined ? new Map() : listing(goalTarget),
          7,
        ),
      ),
    );

  it("lists an amount to set", () => {
    expect(writes(100, null)).toBe(true);
  });

  it("lists a target cleared to $0", () => {
    expect(writes(0, 300)).toBe(true);
  });

  it("lists a fund at $0 whose category the last sync doesn't list", () => {
    expect(writes(0)).toBe(true);
  });

  it("leaves out a fund at $0 whose category has no target", () => {
    expect(writes(0, null)).toBe(false);
  });
});

describe.each(["YNAB", "Actual"])(
  "a push preview to %s for a single fund",
  (destinationLabel) => {
    const renderPreview = (balances: SyncedBalances) =>
      render(
        <PushPreviewModal
          title={`Push to ${destinationLabel}`}
          items={[
            {
              name: "Japan Trip",
              field: "Monthly Goal Target",
              newValue: 300,
              ...syncedGoalTarget(syncedFund(balances, 7)),
            },
          ]}
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
          direction="push"
          destinationLabel={destinationLabel}
        />,
      );

    it("says the category isn't in the last sync, never $0", () => {
      renderPreview(new Map());
      const row = screen.getByText("Japan Trip").closest("tr")!;
      expect(within(row).getByText("not in last sync")).toBeInTheDocument();
      expect(row).not.toHaveTextContent("$0");
    });

    it("shows that it is reading while the last sync loads, never 'not in last sync'", () => {
      renderPreview("loading");
      expect(screen.getByText(/Reading what this changes/)).toBeInTheDocument();
      expect(screen.queryByText("not in last sync")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Push/ })).toBeDisabled();
    });

    it("says the last sync couldn't be read when its read failed, never $0 or loading", () => {
      renderPreview("notRead");
      const row = screen.getByText("Japan Trip").closest("tr")!;
      expect(within(row).getByText("couldn't read")).toBeInTheDocument();
      expect(row).not.toHaveTextContent("$0");
      expect(screen.queryByText(/Reading what this changes/)).toBeNull();
    });
  },
);
