/** emergencyFundReadingOf: its absent states, and each parent's money kept apart. */
import { describe, it, expect } from "vitest";
import { calculateEFund } from "@/lib/pure/savings/efund";
import {
  emergencyFundReadingOf,
  type EmergencyFundReadingInput,
} from "@/lib/pure/savings/emergency-fund-reading";

const buckets = (preTax: number, afterTax: number) => ({
  preTax,
  taxFree: 0,
  hsa: 0,
  afterTax,
  afterTaxBasis: afterTax / 2,
});

const base: EmergencyFundReadingInput = {
  efund: null,
  efundColumn: null,
  savings: { efundMonthsCovered: null, totalSaved: 0, goals: [], warnings: [] },
  goalStandings: [],
  emergencyGoalId: null,
  cash: { amount: 5000, source: "manual", cacheAgeDays: null },
  // Tax Buckets' accounts give the total; the snapshot splits it by tax bucket.
  retirementAccounts: [
    {
      performanceAccountId: 4,
      portfolioAccountIds: [1],
      ownerPersonId: 1,
      ownerName: "Alex",
      category: "401k",
      taxType: "preTax",
      displayName: "Example 401k",
      balance: 100_000,
      slices: [],
      ruleOf55: null,
      rothBasisMeta: null,
      costBasis: null,
      ageThresholdStatus: null,
    },
  ],
  byParent: { Retirement: buckets(80_000, 20_000) },
  snapshotDate: "2026-01-15",
  notes: [],
};

describe("emergencyFundReadingOf", () => {
  it("keeps Retirement money apart, its basis left out, and has no Portfolio half without one", () => {
    const reading = emergencyFundReadingOf(base);
    expect(reading.retirement).toMatchObject({
      total: 100_000,
      byTaxBucket: { preTax: 80_000, afterTax: 20_000, taxFree: 0, hsa: 0 },
    });
    const { retirement } = reading;
    expect(
      (retirement?.accessibleNow ?? 0) +
        (retirement?.locked ?? 0) +
        (retirement?.notJudged ?? 0),
    ).toBe(100_000);
    expect(reading.portfolio).toBeNull();
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "notSetUp" },
    });
  });

  it("with a fund but no essential spending, has no months and asks for essentials", () => {
    const efund = calculateEFund({
      emergencyFundBalance: 4000,
      outstandingSelfLoans: 0,
      essentialMonthlyExpenses: 0,
      targetMonths: 4,
      asOfDate: new Date(2026, 0, 15),
    });
    const reading = emergencyFundReadingOf({ ...base, efund, byParent: {} });
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "noEssentials" },
      sentence: "Set your essential expenses to measure the emergency fund",
      checkup: { months: null },
      emergencyFund: { balance: 4000, currentMonths: null },
      retirement: null,
    });
  });
});
