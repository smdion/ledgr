/**
 * The per-account ledger: keys, growth, clamps, the year's balance rows and
 * the tracked Roth basis. The contribution cases are in
 * individual-account-tracking.test.ts.
 */
import { describe, it, expect } from "vitest";
import { describeEligibility } from "@/lib/config/eligibility-labels";
import { formatCurrency } from "@/lib/utils/format";
import {
  makeIndKey,
  specKeyOf,
  applyIndividualGrowth,
  accrueIndividualBasis,
  depleteIndividualBasis,
} from "@/lib/pure/engine/individual-accounts/ledger";
import {
  clampIndividualBalances,
  buildIndividualYearBalances,
  clampIndividualBasis,
} from "@/lib/pure/engine/individual-accounts/reconcile";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import {
  makeIndividualAccount,
  makeContributionSpec,
} from "../fixtures/engine-fixtures";
import {
  computeWithdrawalEligibility,
  type EligibilityRecord,
} from "@/lib/pure/accounts/eligibility";
import {
  initRothBasisState,
  trackedBasisOf,
} from "@/lib/pure/accounts/roth-basis-tracking";
import type { RothBasisState } from "@/lib/pure/accounts/roth-basis-tracking";
import { noAllowance } from "./individual-account-tracking-helpers";

describe("makeIndKey", () => {
  it("keys a part by its account's id, category and tax type", () => {
    const fn = makeIndKey();
    expect(
      fn({
        name: "My 401k",
        performanceAccountId: 4,
        category: "401k",
        taxType: "preTax",
      }),
    ).toBe("acct:4:401k::preTax::joint");
  });

  it("includes ownerPersonId so two owners' parts of one account don't collide", () => {
    const fn = makeIndKey();
    const part = {
      name: "401k",
      performanceAccountId: 4,
      category: "401k",
      taxType: "preTax",
    } as const;
    const alice = fn({ ...part, ownerPersonId: 1 });
    const bob = fn({ ...part, ownerPersonId: 2 });
    expect(alice).not.toBe(bob);
    expect(alice).toBe("acct:4:401k::preTax::1");
    expect(bob).toBe("acct:4:401k::preTax::2");
  });

  it("keeps two same-named accounts of one owner apart", () => {
    const fn = makeIndKey();
    const part = {
      name: "Brokerage",
      category: "brokerage",
      taxType: "afterTax",
    } as const;
    expect(fn({ ...part, performanceAccountId: 4 })).not.toBe(
      fn({ ...part, performanceAccountId: 5 }),
    );
  });
});

describe("specKeyOf", () => {
  it("is the spec's contribution account, whatever its name, person or tax treatment", () => {
    const spec = (over: Partial<ContributionSpec>) =>
      makeContributionSpec({
        contributionAccountId: 3,
        account: { kind: "unlinked" },
        ...over,
      });
    expect(specKeyOf(spec({}))).toBe(
      specKeyOf(spec({ name: "Other", personId: 2, taxTreatment: "pre_tax" })),
    );
    expect(specKeyOf(spec({}))).not.toBe(
      specKeyOf(spec({ contributionAccountId: 4 })),
    );
  });

  it("two specs of one person, type and tax treatment keep two keys", () => {
    const twoJobs = [1, 2].map((contributionAccountId) =>
      makeContributionSpec({
        name: "401k",
        personId: 1,
        taxTreatment: "pre_tax",
        contributionAccountId,
        account: { kind: "unlinked" },
      }),
    );
    expect(new Set(twoJobs.map(specKeyOf)).size).toBe(2);
  });
});

describe("applyIndividualGrowth", () => {
  const indKey = makeIndKey();

  it("applies return rate to each account", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 100000);

    const growth = applyIndividualGrowth(accounts, indKey, indBal, 0.07);
    expect(growth.get(indKey(accounts[0]!))!).toBeCloseTo(7000, 0);
    expect(indBal.get(indKey(accounts[0]!))!).toBeCloseTo(107000, 0);
  });

  it("clamps negative balances when option is set", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), -500);

    const growth = applyIndividualGrowth(accounts, indKey, indBal, 0.07, true);
    // Negative balance clamped to 0, so growth should be 0
    expect(growth.get(indKey(accounts[0]!))!).toBe(0);
  });

  it("does not clamp by default", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), -500);

    const growth = applyIndividualGrowth(accounts, indKey, indBal, 0.07);
    // Growth on -500 at 7% = -35
    expect(growth.get(indKey(accounts[0]!))!).toBeCloseTo(-35, 0);
  });
});

describe("clampIndividualBalances", () => {
  const indKey = makeIndKey();

  it("clamps negative balances to zero", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
      makeIndividualAccount({ name: "B", category: "ira", taxType: "taxFree" }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), -100);
    indBal.set(indKey(accounts[1]!), 5000);

    clampIndividualBalances(accounts, indKey, indBal);
    expect(indBal.get(indKey(accounts[0]!))!).toBe(0);
    expect(indBal.get(indKey(accounts[1]!))!).toBe(5000);
  });
});

// ---------------------------------------------------------------------------
// buildIndividualYearBalances
// ---------------------------------------------------------------------------

describe("buildIndividualYearBalances", () => {
  const indKey = makeIndKey();

  it("builds accumulation records with contribution breakdown", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "401k",
        category: "401k",
        taxType: "preTax",
        ownerName: "Alice",
      }),
    ];
    const k = indKey(accounts[0]!);
    const indBal = new Map([[k, 112000]]);
    const indParentCat = new Map([[k, "Retirement"]]);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      indParentCat,
      "accumulation",
      {
        contribs: new Map([[k, 5000]]),
        match: new Map([[k, 2500]]),
        growth: new Map([[k, 4500]]),
      },
    );

    expect(result).toHaveLength(1);
    expect(result[0]!.name).toBe("401k");
    expect(result[0]!.balance).toBe(112000);
    expect(result[0]!.contribution).toBe(5000);
    expect(result[0]!.employerMatch).toBe(2500);
    expect(result[0]!.growth).toBe(4500);
    expect(result[0]!.parentCategory).toBe("Retirement");
  });

  it("includes overflow/intentional/ramp for brokerage accounts", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Brokerage",
        category: "brokerage",
        taxType: "afterTax",
      }),
    ];
    const k = indKey(accounts[0]!);
    const indBal = new Map([[k, 50000]]);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "accumulation",
      {
        contribs: new Map([[k, 8000]]),
        intentional: new Map([[k, 5000]]),
        overflow: new Map([[k, 2000]]),
        ramp: new Map([[k, 1000]]),
        growth: new Map([[k, 3000]]),
      },
    );

    expect(result[0]!.intentionalContribution).toBe(5000);
    expect(result[0]!.overflowContribution).toBe(2000);
    expect(result[0]!.rampContribution).toBe(1000);
  });

  it("does NOT include overflow fields for non-brokerage accounts", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "401k",
        category: "401k",
        taxType: "preTax",
      }),
    ];
    const k = indKey(accounts[0]!);
    const indBal = new Map([[k, 100000]]);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "accumulation",
      { contribs: new Map([[k, 5000]]) },
    );

    expect(result[0]!).not.toHaveProperty("intentionalContribution");
    expect(result[0]!).not.toHaveProperty("overflowContribution");
    expect(result[0]!).not.toHaveProperty("rampContribution");
  });

  it("builds decumulation records with withdrawal", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "IRA",
        category: "ira",
        taxType: "preTax",
        ownerName: "Alice",
      }),
    ];
    const k = indKey(accounts[0]!);
    const indBal = new Map([[k, 85000]]);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "decumulation",
      {
        growth: new Map([[k, 5000]]),
        withdrawal: new Map([[k, 20000]]),
      },
    );

    expect(result[0]!.contribution).toBe(0);
    expect(result[0]!.employerMatch).toBe(0);
    expect(result[0]!.growth).toBe(5000);
    expect(result[0]!.draw?.withdrawal).toBe(20000);
    expect(result[0]!.balance).toBe(85000);
  });

  it("passes eligibilityLocked/reason through from the eligibility record (v0.7.8 follow-up)", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Locked 401k",
        category: "401k",
        taxType: "preTax",
      }),
      makeIndividualAccount({
        name: "No Eligibility Data",
        category: "brokerage",
        taxType: "afterTax",
      }),
    ];
    const kLocked = indKey(accounts[0]!);
    const kNoData = indKey(accounts[1]!);
    const indBal = new Map([
      [kLocked, 50000],
      [kNoData, 10000],
    ]);
    const eligibility: EligibilityRecord = noAllowance({
      byKey: new Map([
        [
          kLocked,
          {
            indKey: kLocked,
            category: "401k",
            taxType: "preTax",
            penaltyFreeAmount: 0,
            penaltyExposedAmount: 50000,
            locked: true,
            reason: {
              kind: "locked",
              gate: "rule_of_55_or_age",
              currentAge: 40,
            },
            allowPenalizedWithdrawals: false,
          },
        ],
      ]),
      totalPenaltyExposed: 50000,
      penaltyExposedTrad: {
        "401k": 50000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
      penaltyExposedRoth: {
        "401k": 0,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
      penaltyExposedTotal: {
        "401k": 50000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
    });

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "decumulation",
      {},
      eligibility,
    );

    const locked = result.find((r) => r.name === "Locked 401k")!;
    expect(locked.draw?.eligibilityLocked).toBe(true);
    expect(describeEligibility(locked.draw!.reason!, formatCurrency)).toBe(
      "Locked until Rule of 55 or age 59½ (currently 40)",
    );

    // No entry in eligibility.byKey for this account (e.g. eligibility
    // wasn't computed this year, or the account has no owner) — fields
    // stay absent rather than defaulting to a misleading "not locked".
    const noData = result.find((r) => r.name === "No Eligibility Data")!;
    expect(noData.draw?.eligibilityLocked).toBeUndefined();
    expect(noData.draw?.reason).toBeUndefined();
  });

  it("reports a balance under $1 to the cent", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
    ];
    const k = indKey(accounts[0]!);
    const indBal = new Map([[k, 0.454]]);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "accumulation",
      {},
    );

    expect(result[0]!.balance).toBe(0.45);
  });

  it("handles multiple accounts", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "A", category: "401k", taxType: "preTax" }),
      makeIndividualAccount({ name: "B", category: "ira", taxType: "taxFree" }),
      makeIndividualAccount({
        name: "C",
        category: "brokerage",
        taxType: "afterTax",
      }),
    ];
    const indBal = new Map<string, number>();
    for (const a of accounts) indBal.set(indKey(a), 10000);

    const result = buildIndividualYearBalances(
      accounts,
      indKey,
      indBal,
      new Map(),
      "accumulation",
      {},
    );

    expect(result).toHaveLength(3);
    expect(result.every((r) => r.balance === 10000)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Tracked Roth basis (v0.7.8 follow-up)
// ---------------------------------------------------------------------------

describe("accrueIndividualBasis", () => {
  const indKey = makeIndKey();

  it("grows an account's tracked basis by its contribution this year", () => {
    const roth = makeIndividualAccount({
      name: "Roth 401k",
      category: "401k",
      taxType: "taxFree",
    });
    const k = indKey(roth);
    const indBasis = new Map<string, RothBasisState>([
      [k, initRothBasisState(null, 2026)],
    ]);
    accrueIndividualBasis([roth], indKey, indBasis, new Map([[k, 8000]]));
    expect(indBasis.get(k)!.contributionBasis).toBe(8000);
  });

  it("is a no-op for an account with no indBasis entry (non-Roth account)", () => {
    const trad = makeIndividualAccount({
      name: "Trad 401k",
      category: "401k",
      taxType: "preTax",
    });
    const k = indKey(trad);
    const indBasis = new Map<string, RothBasisState>(); // no entry
    accrueIndividualBasis([trad], indKey, indBasis, new Map([[k, 8000]]));
    expect(indBasis.has(k)).toBe(false);
  });
});

describe("depleteIndividualBasis", () => {
  const indKey = makeIndKey();

  it("decrements tracked basis by the basis portion of this year's withdrawal (basis_first / IRA)", () => {
    const ira = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k = indKey(ira);
    const indBasis = new Map<string, RothBasisState>([
      [
        k,
        {
          contributionBasis: 10000,
          conversionLayers: [],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
    ]);
    const draws = depleteIndividualBasis({
      indAccounts: [ira],
      indKey,
      indBasis,
      preWithdrawalBalance: new Map([[k, 50000]]),
      withdrawals: new Map([[k, 6000]]),
    });
    expect(indBasis.get(k)!.contributionBasis).toBe(4000);
    expect(draws.get(k)!.contributionDrawn).toBe(6000);
    // Conservation: basis + conversion + growth drawn equals the withdrawal.
    const d = draws.get(k)!;
    expect(d.contributionDrawn + d.conversionDrawn + d.growthDrawn).toBe(6000);
  });

  it("depletes proportionally for pro_rata (401k Roth sub-election)", () => {
    const roth401k = makeIndividualAccount({
      name: "Roth 401k",
      category: "401k",
      taxType: "taxFree",
    });
    const k = indKey(roth401k);
    const indBasis = new Map<string, RothBasisState>([
      [
        k,
        {
          contributionBasis: 20000,
          conversionLayers: [],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
    ]);
    // 20k basis / 100k balance = 20% basis ratio.
    const draws = depleteIndividualBasis({
      indAccounts: [roth401k],
      indKey,
      indBasis,
      preWithdrawalBalance: new Map([[k, 100000]]),
      withdrawals: new Map([[k, 10000]]),
    });
    expect(draws.get(k)!.contributionDrawn).toBeCloseTo(2000, 0);
    expect(indBasis.get(k)!.contributionBasis).toBeCloseTo(18000, 0);
  });

  it("skips accounts with no withdrawal this year (no-op, no draw entry)", () => {
    const ira = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k = indKey(ira);
    const indBasis = new Map<string, RothBasisState>([
      [k, initRothBasisState(null, 2026)],
    ]);
    const draws = depleteIndividualBasis({
      indAccounts: [ira],
      indKey,
      indBasis,
      preWithdrawalBalance: new Map([[k, 50000]]),
      withdrawals: new Map(), // no withdrawal entry at all
    });
    expect(draws.has(k)).toBe(false);
  });

  it("conservation invariant holds across multiple mixed accounts", () => {
    const iraRoth = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k401kRoth = makeIndividualAccount({
      name: "Roth 401k",
      category: "401k",
      taxType: "taxFree",
    });
    const kIra = indKey(iraRoth);
    const k401k = indKey(k401kRoth);
    const indBasis = new Map<string, RothBasisState>([
      [
        kIra,
        {
          contributionBasis: 5000,
          conversionLayers: [{ year: 2021, amount: 2000 }],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
      [
        k401k,
        {
          contributionBasis: 15000,
          conversionLayers: [],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
    ]);
    const withdrawals = new Map([
      [kIra, 4000],
      [k401k, 30000],
    ]);
    const draws = depleteIndividualBasis({
      indAccounts: [iraRoth, k401kRoth],
      indKey,
      indBasis,
      preWithdrawalBalance: new Map([
        [kIra, 20000],
        [k401k, 60000],
      ]),
      withdrawals,
    });
    for (const [key, wd] of withdrawals) {
      const d = draws.get(key)!;
      expect(
        d.contributionDrawn + d.conversionDrawn + d.growthDrawn,
      ).toBeCloseTo(wd, 0);
    }
  });
});

describe("clampIndividualBasis", () => {
  const indKey = makeIndKey();

  it("clamps tracked basis down when the balance has shrunk below it", () => {
    const ira = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k = indKey(ira);
    const indBasis = new Map<string, RothBasisState>([
      [
        k,
        {
          contributionBasis: 10000,
          conversionLayers: [{ year: 2020, amount: 5000 }],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
    ]);
    clampIndividualBasis([ira], indKey, indBasis, new Map([[k, 8000]]));
    expect(trackedBasisOf(indBasis.get(k)!)).toBeLessThanOrEqual(8000);
  });

  it("zeroes basis for a dust-cleaned ($0) account", () => {
    const ira = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k = indKey(ira);
    const indBasis = new Map<string, RothBasisState>([
      [
        k,
        {
          contributionBasis: 500,
          conversionLayers: [],
          sourceYear: 2020,
          isSeeded: false,
          stale: false,
        },
      ],
    ]);
    clampIndividualBasis([ira], indKey, indBasis, new Map([[k, 0]]));
    expect(indBasis.get(k)!.contributionBasis).toBe(0);
  });
});

describe("buildIndividualYearBalances — tracked basis fields", () => {
  const indKey = makeIndKey();

  it("populates rothBasisRemaining/rothBasisDrawn/rothBasisUncertain when basis/draws maps are supplied", () => {
    const roth = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
    });
    const k = indKey(roth);
    const indBal = new Map([[k, 20000]]);
    const indBasis = new Map<string, RothBasisState>([
      [
        k,
        {
          contributionBasis: 6000,
          conversionLayers: [],
          sourceYear: 2019,
          isSeeded: true,
          stale: true,
        },
      ],
    ]);
    const draws = new Map([
      [k, { contributionDrawn: 1000, conversionDrawn: 0, growthDrawn: 500 }],
    ]);

    const result = buildIndividualYearBalances(
      [roth],
      indKey,
      indBal,
      new Map(),
      "decumulation",
      {
        withdrawal: new Map([[k, 1500]]),
        basis: indBasis,
        draws,
        rothTax: new Map([[k, { taxableGrowth: 500 }]]),
      },
    );
    expect(result[0]!.roth?.basisRemaining).toBe(6000);
    expect(result[0]!.roth?.drawn).toEqual({
      basis: 1000,
      growth: 500,
      taxableGrowth: 500,
    });
    expect(result[0]!.roth?.basisUncertain).toBe(true);
  });

  it("a draw from a conversion in its clock: the row states what is penalized, by conversion", () => {
    // Owner 50 in 2026. 50,000 held: contributions 5,000 and 2018's 10,000
    // are penalty-free; 25,000 drawn takes 10,000 of 2024's conversion.
    const roth = makeIndividualAccount({
      name: "Roth IRA",
      category: "ira",
      taxType: "taxFree",
      ownerPersonId: 1,
    });
    const k = indKey(roth);
    const basis: RothBasisState = {
      contributionBasis: 5000,
      conversionLayers: [
        { year: 2018, amount: 10000 },
        { year: 2024, amount: 20000 },
      ],
      sourceYear: 2026,
      isSeeded: false,
      stale: false,
    };
    const eligibility = computeWithdrawalEligibility({
      year: 2026,
      indAccounts: [{ ...roth, ownerBirth: { year: 1976, month: 1 } }],
      indBalance: new Map([[k, 50000]]),
      indKey,
      indBasis: new Map([[k, basis]]),
    });
    const result = buildIndividualYearBalances(
      [roth],
      indKey,
      new Map([[k, 25000]]),
      new Map(),
      "decumulation",
      {
        withdrawal: new Map([[k, 25000]]),
        draws: new Map([
          [
            k,
            { contributionDrawn: 5000, conversionDrawn: 20000, growthDrawn: 0 },
          ],
        ]),
      },
      eligibility,
    );
    expect(result[0]!.draw?.penalized).toEqual({
      amount: 10000,
      conversions: [{ year: 2024, taken: 10000 }],
    });
  });

  it("leaves basis fields absent when no basis map is supplied (byte-identity for non-Roth callers)", () => {
    const trad = makeIndividualAccount({
      name: "Trad 401k",
      category: "401k",
      taxType: "preTax",
    });
    const k = indKey(trad);
    const result = buildIndividualYearBalances(
      [trad],
      indKey,
      new Map([[k, 20000]]),
      new Map(),
      "decumulation",
      { withdrawal: new Map([[k, 1500]]) },
    );
    expect(result[0]!.roth).toBeUndefined();
  });
});
