import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { resetTrpcMock } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

import { PlanHealthCard } from "@/components/retirement/plan-health";
import { planHealthCallouts } from "@/lib/pure/retirement/plan-health-callouts";
import { AccountDetailRow } from "@/app/(dashboard)/tax-buckets/tax-buckets-account-row";
import type { AccountAnalysisEntry } from "@/lib/pure/accounts/tax-buckets/tax-bucket-analysis";

/** React's console warning for two children with the same key. */
function duplicateKeyWarnings(spy: { mock: { calls: unknown[][] } }) {
  return spy.mock.calls.filter((args) =>
    args.some((a) => typeof a === "string" && /same key/.test(a)),
  );
}

afterEach(() => {
  resetTrpcMock();
  vi.restoreAllMocks();
});

describe("list keys", () => {
  it("gives an HSA flagged twice in the contribution order two keys", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <PlanHealthCard
        projectionInput={{ selection: {} }}
        callouts={planHealthCallouts({
          // HSA after a taxable account and after another tax-advantaged one.
          accumulationOrder: ["401k", "brokerage", "hsa"],
          currentAge: 40,
          currentStockAllocationPercent: null,
          growthAboveShipped: null,
          growingPay: [],
          inflationRate: 0.03,
          retirementHorizonYears: 30,
          hasBudgetLink: false,
          hasSocialSecurity: false,
          runningStrategy: "guyton_klinger",
        })}
      />,
    );
    expect(duplicateKeyWarnings(spy)).toEqual([]);
  });

  it("gives two Conversion basis slices of one Roth two keys", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const entry: AccountAnalysisEntry = {
      performanceAccountId: 1,
      portfolioAccountIds: [1],
      ownerPersonId: 1,
      ownerName: "Alex",
      category: "ira",
      taxType: "taxFree",
      displayName: "Alex's Roth IRA",
      balance: 30_000,
      slices: [
        {
          label: "Contribution basis",
          amount: 10_000,
          penaltyFree: true,
          taxFree: true,
        },
        {
          label: "Conversion basis",
          amount: 5_000,
          penaltyFree: true,
          taxFree: true,
        },
        {
          label: "Conversion basis",
          amount: 5_000,
          penaltyFree: false,
          taxFree: true,
        },
        { label: "Growth", amount: 10_000, penaltyFree: false, taxFree: false },
      ],
      ruleOf55: null,
      rothBasisMeta: null,
      costBasis: null,
      ageThresholdStatus: null,
    };
    render(
      <AccountDetailRow
        entry={entry}
        view="now"
        fmt={(n) => String(n)}
        canEdit={false}
        onSaveRothBasis={() => {}}
        onSaveSeparationDate={() => {}}
      />,
    );
    expect(duplicateKeyWarnings(spy)).toEqual([]);
  });
});
