/**
 * computeEarlyWithdrawalPenalty: the locked dollars a draw took, at each account type's rate
 * (10%, IRC 72(t)(1); an HSA's 20%, IRC 223(f)(4)(A)).
 */
import { describe, it, expect } from "vitest";
import { computeEarlyWithdrawalPenalty } from "@/lib/pure/accounts/early-withdrawal-penalty";
import {
  computeWithdrawalEligibility,
  type AccountEligibility,
  type EligibilityRecord,
} from "@/lib/pure/accounts/eligibility";
import type { AccountCategory } from "@/lib/config/account-types";
import {
  EARLY_WITHDRAWAL_PENALTY_RATE,
  HSA_NON_MEDICAL_PENALTY_RATE,
} from "@/lib/constants";

function makeExposure(
  entries: Record<
    string,
    {
      category: AccountCategory;
      penaltyFreeAmount: number;
      penaltyExposedAmount: number;
    }
  >,
): EligibilityRecord {
  const byKey = new Map<string, AccountEligibility>(
    Object.entries(entries).map(([key, e]) => [
      key,
      {
        indKey: key,
        category: e.category,
        taxType: "preTax",
        penaltyFreeAmount: e.penaltyFreeAmount,
        penaltyExposedAmount: e.penaltyExposedAmount,
        locked: e.penaltyFreeAmount <= 0 && e.penaltyExposedAmount > 0,
        reason: { kind: "always_available" },
      },
    ]),
  );
  return {
    byKey,
    totalPenaltyExposed: 0,
    penaltyExposedTrad: {} as Record<AccountCategory, number>,
    penaltyExposedRoth: {} as Record<AccountCategory, number>,
    penaltyExposedTotal: {} as Record<AccountCategory, number>,
  };
}

describe("computeEarlyWithdrawalPenalty", () => {
  it("charges the standard 10% rate on a traditional IRA/401k/403b", () => {
    const exposure = makeExposure({
      k1: {
        category: "401k",
        penaltyFreeAmount: 0,
        penaltyExposedAmount: 50000,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["k1", 10000]]),
    });
    expect(result.penalizedAmount).toBe(10000);
    expect(result.penaltyCost).toBeCloseTo(
      10000 * EARLY_WITHDRAWAL_PENALTY_RATE,
      2,
    );
    expect(EARLY_WITHDRAWAL_PENALTY_RATE).toBe(0.1);
  });

  it("charges the higher 20% rate on HSA non-medical withdrawals, not the 10% IRA rate", () => {
    const exposure = makeExposure({
      k1: {
        category: "hsa",
        penaltyFreeAmount: 0,
        penaltyExposedAmount: 20000,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["k1", 5000]]),
    });
    expect(result.penalizedAmount).toBe(5000);
    expect(result.penaltyCost).toBeCloseTo(
      5000 * HSA_NON_MEDICAL_PENALTY_RATE,
      2,
    );
    expect(HSA_NON_MEDICAL_PENALTY_RATE).toBe(0.2);
    expect(result.penaltyCost).toBeGreaterThan(
      5000 * EARLY_WITHDRAWAL_PENALTY_RATE,
    );
  });

  it("only prices the portion of a withdrawal beyond the account's penalty-free capacity", () => {
    const exposure = makeExposure({
      k1: {
        category: "ira",
        penaltyFreeAmount: 15000,
        penaltyExposedAmount: 5000,
      },
    });
    // Withdraws 18000 -- 15000 is the penalty-free capacity, so only 3000
    // of this specific draw is penalized, not the full 5000 of exposure
    // (which was never all withdrawn).
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["k1", 18000]]),
    });
    expect(result.penalizedAmount).toBe(3000);
    expect(result.penaltyCost).toBeCloseTo(
      3000 * EARLY_WITHDRAWAL_PENALTY_RATE,
      2,
    );
  });

  it("charges zero when the withdrawal stays within penalty-free capacity", () => {
    const exposure = makeExposure({
      k1: {
        category: "ira",
        penaltyFreeAmount: 40000,
        penaltyExposedAmount: 60000,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["k1", 40000]]),
    });
    expect(result.penalizedAmount).toBe(0);
    expect(result.penaltyCost).toBe(0);
    expect(result.byKey.size).toBe(0);
  });

  it("never charges a negative penalty when withdrawn is less than penaltyFreeAmount", () => {
    const exposure = makeExposure({
      k1: {
        category: "ira",
        penaltyFreeAmount: 100000,
        penaltyExposedAmount: 0,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["k1", 500]]),
    });
    expect(result.penaltyCost).toBe(0);
    expect(result.penalizedAmount).toBe(0);
  });

  it("sums penalty cost across multiple accounts independently, mixing HSA and IRA rates", () => {
    const exposure = makeExposure({
      ira1: {
        category: "ira",
        penaltyFreeAmount: 0,
        penaltyExposedAmount: 10000,
      },
      hsa1: {
        category: "hsa",
        penaltyFreeAmount: 0,
        penaltyExposedAmount: 10000,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([
        ["ira1", 10000],
        ["hsa1", 10000],
      ]),
    });
    const expected =
      10000 * EARLY_WITHDRAWAL_PENALTY_RATE +
      10000 * HSA_NON_MEDICAL_PENALTY_RATE;
    expect(result.penaltyCost).toBeCloseTo(expected, 2);
    expect(result.penalizedAmount).toBe(20000);
    expect(result.byKey.size).toBe(2);
  });

  it("ignores an account with no withdrawal recorded at all", () => {
    const exposure = makeExposure({
      k1: {
        category: "ira",
        penaltyFreeAmount: 0,
        penaltyExposedAmount: 50000,
      },
    });
    const result = computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map(),
    });
    expect(result.penaltyCost).toBe(0);
    expect(result.penalizedAmount).toBe(0);
  });
});

describe("a Roth draw before 59½: contributions bear no penalty, converted money and growth do", () => {
  // Owner born 1976, so 50 in 2026: under 59½, no Rule of 55.
  const key = (a: { name: string }) => a.name;
  const priced = (opts: {
    category: AccountCategory;
    balance: number;
    contributionBasis: number;
    conversionBasis: number;
    take: number;
  }) => {
    const account = {
      name: "roth",
      category: opts.category,
      taxType: "taxFree",
      ownerPersonId: 1,
      ownerBirth: { year: 1976, month: 1 },
    };
    const exposure = computeWithdrawalEligibility({
      year: 2026,
      indAccounts: [account],
      indBalance: new Map([["roth", opts.balance]]),
      indKey: key,
      indBasis: new Map([
        [
          "roth",
          {
            contributionBasis: opts.contributionBasis,
            conversionBasis: opts.conversionBasis,
            sourceYear: 2026,
            isSeeded: false,
            stale: false,
          },
        ],
      ]),
    });
    return computeEarlyWithdrawalPenalty({
      exposure,
      withdrawnByKey: new Map([["roth", opts.take]]),
    }).byKey.get("roth");
  };
  const rothIra = {
    category: "ira" as const,
    balance: 50_000,
    contributionBasis: 5_000,
    conversionBasis: 30_000,
  };

  it("a Roth IRA: 25,000 past 5,000 of contributions is 20,000 locked, 2,000 of penalty", () => {
    expect(priced({ ...rothIra, take: 25_000 })).toEqual({
      amount: 20_000,
      cost: 2_000,
    });
  });

  it("a Roth IRA draw inside its contributions bears none", () => {
    expect(priced({ ...rothIra, take: 5_000 })).toBeUndefined();
  });

  it("a Roth 401(k) that holds converted money and growth bears it on the whole draw", () => {
    expect(
      priced({
        category: "401k",
        balance: 100_000,
        contributionBasis: 0,
        conversionBasis: 20_000,
        take: 10_000,
      }),
    ).toEqual({ amount: 10_000, cost: 1_000 });
  });
});
