import { describe, it, expect } from "vitest";
import {
  credentialsRefusedSentence,
  noBudgetAppRefusal,
  noConnectionRefusal,
  noSyncedMonthRefusal,
  orphanedLinkFact,
  orphanedLinkRefusal,
} from "@/lib/config/display-labels";

const ADMIN = true;
const VIEWER = false;
const groceries = { name: "Groceries", kind: "budget item" } as const;
const roofFund = { name: "Roof Fund", kind: "savings goal" } as const;

describe("an orphaned link's refusal points at the page that links it again", () => {
  it("a budget item's at the Budget page", () => {
    expect(orphanedLinkRefusal("Actual", ADMIN, groceries)).toBe(
      '"Groceries" is linked to a category that no longer exists in Actual. Link it again on the Budget page.',
    );
    expect(orphanedLinkRefusal("Actual", VIEWER, groceries)).toBe(
      '"Groceries" is linked to a category that no longer exists in Actual. An admin can link it again on the Budget page.',
    );
  });

  it("a savings goal's at the Savings page", () => {
    expect(orphanedLinkRefusal("YNAB", ADMIN, roofFund)).toBe(
      '"Roof Fund" is linked to a category that no longer exists in YNAB. Relink it on the Savings page.',
    );
    expect(orphanedLinkRefusal("YNAB", VIEWER, roofFund)).toBe(
      '"Roof Fund" is linked to a category that no longer exists in YNAB. An admin can relink it on the Savings page.',
    );
  });
});

describe("budget app refusals", () => {
  it("give an admin the step in Settings → Integrations", () => {
    expect(noBudgetAppRefusal(ADMIN)).toBe(
      "No budget app is chosen for sync. Choose one in Settings → Integrations.",
    );
    expect(noConnectionRefusal("ynab", ADMIN)).toBe(
      "No YNAB connection is set up. Save its credentials in Settings → Integrations first.",
    );
  });

  it("tell a viewer an admin can take it", () => {
    expect(noBudgetAppRefusal(VIEWER)).toBe(
      "No budget app is chosen for sync. An admin can choose one in Settings → Integrations.",
    );
    expect(noConnectionRefusal("actual", VIEWER)).toBe(
      "No Actual Budget connection is set up. An admin can save its credentials in Settings → Integrations.",
    );
  });

  it("a client states an orphaned link as a fact with no remedy, true for every reader", () => {
    expect(orphanedLinkFact("Actual", "An item")).toBe(
      "An item is linked to a category that no longer exists in Actual.",
    );
  });
});

describe("the remaining step refusals", () => {
  it("a pull with no cached month asks an admin to run Sync, and tells a viewer who can", () => {
    expect(noSyncedMonthRefusal("ynab", ADMIN)).toBe(
      "Ledgr has no copy of this month from YNAB yet. Run Sync first.",
    );
    expect(noSyncedMonthRefusal("actual", VIEWER)).toBe(
      "Ledgr has no copy of this month from Actual Budget yet. An admin can run Sync.",
    );
  });

  it("rejected credentials name the admin who can reconnect, for any reader", () => {
    expect(credentialsRefusedSentence("Tiingo")).toBe(
      "Tiingo didn't accept Ledgr's credentials. An admin can reconnect it in Settings → Integrations.",
    );
  });
});
