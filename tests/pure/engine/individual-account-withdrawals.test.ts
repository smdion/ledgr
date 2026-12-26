/**
 * Per-account withdrawals: the year's draw and a goal's draw spread to each
 * account. The contribution cases are in individual-account-tracking.test.ts.
 */
import { describe, it, expect } from "vitest";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import {
  distributeWithdrawals,
  distributeGoalWithdrawal,
} from "@/lib/pure/engine/individual-accounts/withdrawals";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type { DecumulationSlot } from "@/lib/pure/engine/types";
import {
  makeDecumulationSlot,
  makeIndividualAccount,
} from "../fixtures/engine-fixtures";
import { noteTexts } from "../../helpers/note-texts";
import type { EligibilityRecord } from "@/lib/pure/accounts/eligibility";
import { noAllowance } from "./individual-account-tracking-helpers";

describe("distributeWithdrawals", () => {
  const indKey = makeIndKey();

  // The rounded shares overshoot the slot by a cent here: the parts still
  // take exactly what the slot asks, the first part giving the cent back.
  it.each([
    {
      label: "a brokerage slot over four parts",
      category: "brokerage" as const,
      taxType: "afterTax" as const,
      balances: [100594.65, 100587.89, 50295.64, 50295.63],
      slot: { withdrawal: 28975.84 },
      largestTakes: 9658.93,
    },
    {
      label: "a Traditional slot over two parts",
      category: "401k" as const,
      taxType: "preTax" as const,
      balances: [1000, 1000],
      slot: { withdrawal: 100.01, traditionalWithdrawal: 100.01 },
      largestTakes: 50,
    },
  ])(
    "$label takes exactly the slot's amount when its rounded shares overshoot",
    ({ category, taxType, balances, slot, largestTakes }) => {
      const accounts = balances.map((startingBalance, i) =>
        makeIndividualAccount({
          name: `Part ${i + 1}`,
          category,
          taxType,
          startingBalance,
        }),
      );
      const indBal = new Map(
        accounts.map((ia, i) => [indKey(ia), balances[i]!]),
      );
      const { decumulationIndWithdrawal: drawn } = distributeWithdrawals(
        [makeDecumulationSlot(category, slot)],
        accounts,
        indKey,
        indBal,
      );
      const cents = (x: number) => Math.round(x * 100);
      const total = accounts.reduce((s, ia) => s + drawn.get(indKey(ia))!, 0);
      expect(cents(total)).toBe(cents(slot.withdrawal));
      accounts.forEach((ia, i) =>
        expect(cents(balances[i]! - indBal.get(indKey(ia))!)).toBe(
          cents(drawn.get(indKey(ia))!),
        ),
      );
      expect(drawn.get(indKey(accounts[0]!))).toBe(largestTakes);
    },
  );

  it.each([
    ["a brokerage", { withdrawal: 500 }, "brokerage"],
    [
      "a 401(k)'s Roth side",
      { withdrawal: 500, rothWithdrawal: 500 },
      "401k Roth",
    ],
  ] as const)(
    "a draw on %s with no Retirement part of it is reported, not skipped",
    (_, slot, label) => {
      // Only a Traditional 401(k) part is held: neither draw has a part.
      const accounts = [
        makeIndividualAccount({
          name: "Trad 401k",
          category: "401k",
          taxType: "preTax",
          startingBalance: 1000,
        }),
      ];
      const indBal = new Map([[indKey(accounts[0]!), 1000]]);
      const category = label === "brokerage" ? "brokerage" : "401k";
      const { decumulationIndWithdrawal, warnings } = distributeWithdrawals(
        [makeDecumulationSlot(category, slot)],
        accounts,
        indKey,
        indBal,
      );
      expect(decumulationIndWithdrawal.size).toBe(0);
      expect(noteTexts(warnings)).toEqual([
        `Individual-account shortfall: $500.00 of ${label} withdrawal could not be allocated to any tracked account`,
      ]);
    },
  );

  it("distributes proportionally by balance for single-bucket", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Brokerage A",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 60000,
      }),
      makeIndividualAccount({
        name: "Brokerage B",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 40000,
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 60000);
    indBal.set(indKey(accounts[1]!), 40000);

    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("brokerage", { withdrawal: 10000 }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
    );
    // 60% to A, 40% to B
    const wdA = result.get(indKey(accounts[0]!)) ?? 0;
    const wdB = result.get(indKey(accounts[1]!)) ?? 0;
    expect(wdA).toBeCloseTo(6000, -1);
    expect(wdB).toBeCloseTo(4000, -1);
    // Balances reduced
    expect(indBal.get(indKey(accounts[0]!))!).toBeCloseTo(54000, -1);
  });

  it("routes traditional and roth to correct tax-type accounts", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Trad 401k",
        category: "401k",
        taxType: "preTax",
        startingBalance: 100000,
      }),
      makeIndividualAccount({
        name: "Roth 401k",
        category: "401k",
        taxType: "taxFree",
        startingBalance: 50000,
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 100000);
    indBal.set(indKey(accounts[1]!), 50000);

    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 15000,
        traditionalWithdrawal: 10000,
        rothWithdrawal: 5000,
      }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
    );
    expect(result.get(indKey(accounts[0]!))!).toBe(10000); // trad
    expect(result.get(indKey(accounts[1]!))!).toBe(5000); // roth
  });

  it("v0.7.8 Group 2.2 Tier A: prefers the eligible 401k over the locked one within the same category/tax-slot, until eligible money runs out", () => {
    const eligible = makeIndividualAccount({
      name: "Rule of 55 401k",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 1,
    });
    const locked = makeIndividualAccount({
      name: "Not Yet Eligible 401k",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 2,
    });
    const indBal = new Map<string, number>();
    indBal.set(indKey(eligible), 20000);
    indBal.set(indKey(locked), 100000);

    const eligibility: EligibilityRecord = noAllowance({
      byKey: new Map([
        [
          indKey(eligible),
          {
            indKey: indKey(eligible),
            category: "401k",
            taxType: "preTax",
            penaltyFreeAmount: 20000,
            penaltyExposedAmount: 0,
            locked: false,
            reason: { kind: "rule_of_55" },
            allowPenalizedWithdrawals: false,
          },
        ],
        [
          indKey(locked),
          {
            indKey: indKey(locked),
            category: "401k",
            taxType: "preTax",
            penaltyFreeAmount: 0,
            penaltyExposedAmount: 100000,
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
      totalPenaltyExposed: 100000,
      penaltyExposedTrad: {
        "401k": 100000,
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
        "401k": 100000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
    });

    // Withdrawal need ($12k) fits entirely within the eligible account's
    // balance ($20k) — the locked account should supply nothing at all.
    const withinEligible: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 12000,
        traditionalWithdrawal: 12000,
      }),
    ];
    const { decumulationIndWithdrawal: resultWithin } = distributeWithdrawals(
      withinEligible,
      [eligible, locked],
      indKey,
      new Map(indBal),
      eligibility,
    );
    expect(resultWithin.get(indKey(eligible))).toBe(12000);
    expect(resultWithin.get(indKey(locked)) ?? 0).toBe(0);

    // Withdrawal need ($30k) exceeds the eligible account's balance ($20k)
    // — eligible money is drawn first and fully, the remainder ($10k) falls
    // through to the locked account (soft/penalized-but-available model,
    // not a hard block).
    const exceedsEligible: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 30000,
        traditionalWithdrawal: 30000,
      }),
    ];
    const { decumulationIndWithdrawal: resultExceeds } = distributeWithdrawals(
      exceedsEligible,
      [eligible, locked],
      indKey,
      new Map(indBal),
      eligibility,
    );
    expect(resultExceeds.get(indKey(eligible))).toBe(20000);
    expect(resultExceeds.get(indKey(locked))).toBe(10000);
  });

  it("R41: a residual that must reach into penalty-exposed money draws from an allowed account before a disallowed sibling's", () => {
    const allowed = makeIndividualAccount({
      name: "Allowed 401k",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 1,
    });
    const disallowed = makeIndividualAccount({
      name: "Disallowed 401k",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 2,
    });
    const indBal = new Map<string, number>();
    indBal.set(indKey(allowed), 20000);
    indBal.set(indKey(disallowed), 20000);

    const zeroByCat = (v = 0) => ({
      "401k": v,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
    });
    const eligibility: EligibilityRecord = {
      byKey: new Map([
        [
          indKey(allowed),
          {
            indKey: indKey(allowed),
            category: "401k",
            taxType: "preTax",
            penaltyFreeAmount: 0,
            penaltyExposedAmount: 20000,
            locked: true,
            reason: {
              kind: "locked",
              gate: "rule_of_55_or_age",
              currentAge: 40,
            },
            allowPenalizedWithdrawals: true,
          },
        ],
        [
          indKey(disallowed),
          {
            indKey: indKey(disallowed),
            category: "401k",
            taxType: "preTax",
            penaltyFreeAmount: 0,
            penaltyExposedAmount: 20000,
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
      totalPenaltyExposed: 40000,
      penaltyExposedTrad: zeroByCat(40000),
      penaltyExposedRoth: zeroByCat(),
      penaltyExposedTotal: zeroByCat(40000),
      // Only the disallowed account's exposure remains "still excluded" —
      // matches what subtractPenaltyExposed would have already pulled out
      // of the category pool upstream in routeForMode.
      penaltyExposedTradStillExcluded: zeroByCat(20000),
      penaltyExposedRothStillExcluded: zeroByCat(),
      penaltyExposedTotalStillExcluded: zeroByCat(20000),
      totalPenaltyExposedStillExcluded: 20000,
      reachableByCategory: {}, // no reachability cap
    };

    // routeForMode already decided the category needs $15k, which the
    // (now partially-included) pool can supply — this call only tests the
    // fan-out's account-level preference among the two individual accounts.
    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 15000,
        traditionalWithdrawal: 15000,
      }),
    ];
    const { decumulationIndWithdrawal } = distributeWithdrawals(
      slots,
      [allowed, disallowed],
      indKey,
      new Map(indBal),
      eligibility,
    );
    expect(decumulationIndWithdrawal.get(indKey(allowed))).toBe(15000);
    expect(decumulationIndWithdrawal.get(indKey(disallowed)) ?? 0).toBe(0);

    // Need exceeds the allowed account's entire balance ($20k) — the
    // residual is reported as a shortfall rather than falling through to
    // the disallowed sibling's exposed balance, which must stay fully
    // unreachable regardless (see `distributeProportionallyPreferring
    // PenaltyFree`'s docblock).
    const bigSlots: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 30000,
        traditionalWithdrawal: 30000,
      }),
    ];
    const { decumulationIndWithdrawal: bigResult, warnings } =
      distributeWithdrawals(
        bigSlots,
        [allowed, disallowed],
        indKey,
        new Map(indBal),
        eligibility,
      );
    expect(bigResult.get(indKey(allowed))).toBe(20000);
    expect(bigResult.get(indKey(disallowed)) ?? 0).toBe(0);
    expect(warnings.length).toBeGreaterThan(0);
    expect(noteTexts(warnings)[0]).toContain("$10000.00");
  });

  it("R41: a residual splits proportionally across MULTIPLE allowed accounts by exposed balance", () => {
    const allowedA = makeIndividualAccount({
      name: "Allowed A",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 1,
    });
    const allowedB = makeIndividualAccount({
      name: "Allowed B",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 1,
    });
    const disallowed = makeIndividualAccount({
      name: "Disallowed",
      category: "401k",
      taxType: "preTax",
      ownerPersonId: 2,
    });
    const indBal = new Map<string, number>();
    indBal.set(indKey(allowedA), 30000); // 3x allowedB's balance
    indBal.set(indKey(allowedB), 10000);
    indBal.set(indKey(disallowed), 50000);

    const zeroByCat = (v = 0) => ({
      "401k": v,
      "403b": 0,
      ira: 0,
      hsa: 0,
      brokerage: 0,
    });
    const acctEligibility = (
      k: string,
      penaltyExposedAmount: number,
      allowPenalizedWithdrawals: boolean,
    ) => ({
      indKey: k,
      category: "401k" as const,
      taxType: "preTax",
      penaltyFreeAmount: 0,
      penaltyExposedAmount,
      locked: true,
      reason: {
        kind: "locked" as const,
        gate: "rule_of_55_or_age" as const,
        currentAge: 40,
      },
      allowPenalizedWithdrawals,
    });
    const eligibility: EligibilityRecord = {
      byKey: new Map([
        [indKey(allowedA), acctEligibility(indKey(allowedA), 30000, true)],
        [indKey(allowedB), acctEligibility(indKey(allowedB), 10000, true)],
        [indKey(disallowed), acctEligibility(indKey(disallowed), 50000, false)],
      ]),
      totalPenaltyExposed: 90000,
      penaltyExposedTrad: zeroByCat(90000),
      penaltyExposedRoth: zeroByCat(),
      penaltyExposedTotal: zeroByCat(90000),
      penaltyExposedTradStillExcluded: zeroByCat(50000),
      penaltyExposedRothStillExcluded: zeroByCat(),
      penaltyExposedTotalStillExcluded: zeroByCat(50000),
      totalPenaltyExposedStillExcluded: 50000,
      reachableByCategory: {}, // no reachability cap
    };

    // routeForMode already decided the category needs $20k, entirely from
    // penalty-exposed money (both allowed accounts are 100% exposed) —
    // this only tests the proportional split ACROSS the two allowed
    // accounts, by their exposed balance (30k : 10k, a 3:1 ratio).
    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 20000,
        traditionalWithdrawal: 20000,
      }),
    ];
    const { decumulationIndWithdrawal } = distributeWithdrawals(
      slots,
      [allowedA, allowedB, disallowed],
      indKey,
      new Map(indBal),
      eligibility,
    );
    expect(decumulationIndWithdrawal.get(indKey(allowedA))).toBe(15000); // 3/4 of 20k
    expect(decumulationIndWithdrawal.get(indKey(allowedB))).toBe(5000); // 1/4 of 20k
    expect(decumulationIndWithdrawal.get(indKey(disallowed)) ?? 0).toBe(0);
  });

  it("falls through to plain proportional distribution when eligibility.totalPenaltyExposed is 0 (byte-identity no-op)", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "A",
        category: "401k",
        taxType: "preTax",
        startingBalance: 60000,
      }),
      makeIndividualAccount({
        name: "B",
        category: "401k",
        taxType: "preTax",
        startingBalance: 40000,
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 60000);
    indBal.set(indKey(accounts[1]!), 40000);
    const eligibility: EligibilityRecord = noAllowance({
      byKey: new Map(),
      totalPenaltyExposed: 0,
      penaltyExposedTrad: {
        "401k": 0,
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
        "401k": 0,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
    });
    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("401k", {
        withdrawal: 10000,
        traditionalWithdrawal: 10000,
      }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
      eligibility,
    );
    // Same 60/40 proportional split as the unmodified path.
    expect(result.get(indKey(accounts[0]!))).toBeCloseTo(6000, -1);
    expect(result.get(indKey(accounts[1]!))).toBeCloseTo(4000, -1);
  });

  it("skips slots with zero withdrawal", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({ name: "HSA", category: "hsa", taxType: "hsa" }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 10000);

    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("hsa", { withdrawal: 0 }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
    );
    expect(result.size).toBe(0);
    expect(indBal.get(indKey(accounts[0]!))!).toBe(10000); // unchanged
  });

  // -------------------------------------------------------------------
  // Portfolio-parented accounts are never a fan-out target
  // -------------------------------------------------------------------

  it("never assigns a withdrawal to a Portfolio-parented account, even when it's the only large balance in its category", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Retirement Brokerage",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 10000,
        parentCategory: "Retirement",
      }),
      makeIndividualAccount({
        name: "Long Term Brokerage",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 1_000_000,
        parentCategory: "Portfolio",
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 10000);
    indBal.set(indKey(accounts[1]!), 1_000_000);

    // A withdrawal within the Retirement-parented account's own capacity --
    // routeForMode's own category-level exclusion should already guarantee
    // this, but the fan-out filter must hold even if it didn't.
    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("brokerage", { withdrawal: 5000 }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
    );
    expect(result.get(indKey(accounts[1]!)) ?? 0).toBe(0);
    expect(result.get(indKey(accounts[0]!)) ?? 0).toBe(5000);
    expect(indBal.get(indKey(accounts[1]!))).toBe(1_000_000); // untouched
  });

  it("treats an account with no parentCategory as Retirement (default)", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "No Parent Category Set",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 10000,
        parentCategory: undefined,
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 10000);
    const slots: DecumulationSlot[] = [
      makeDecumulationSlot("brokerage", { withdrawal: 5000 }),
    ];
    const { decumulationIndWithdrawal: result } = distributeWithdrawals(
      slots,
      accounts,
      indKey,
      indBal,
    );
    expect(result.get(indKey(accounts[0]!))).toBe(5000);
  });
});

describe("distributeGoalWithdrawal", () => {
  const indKey = makeIndKey();

  it("distributes proportionally across Portfolio brokerages only", () => {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Brok A",
        category: "brokerage",
        taxType: "afterTax",
        parentCategory: "Portfolio",
      }),
      makeIndividualAccount({
        name: "Brok B",
        category: "brokerage",
        taxType: "afterTax",
        parentCategory: "Portfolio",
      }),
      makeIndividualAccount({
        name: "Retirement brokerage",
        category: "brokerage",
        taxType: "afterTax",
        parentCategory: "Retirement",
      }),
      makeIndividualAccount({
        name: "401k",
        category: "401k",
        taxType: "preTax",
      }),
    ];
    const indBal = new Map<string, number>();
    indBal.set(indKey(accounts[0]!), 30000);
    indBal.set(indKey(accounts[1]!), 70000);
    indBal.set(indKey(accounts[2]!), 50000);
    indBal.set(indKey(accounts[3]!), 200000);

    distributeGoalWithdrawal(10000, accounts, indKey, indBal);
    // Only the Portfolio brokerages (30% and 70%)
    expect(indBal.get(indKey(accounts[0]!))!).toBeCloseTo(27000, -1);
    expect(indBal.get(indKey(accounts[1]!))!).toBeCloseTo(63000, -1);
    // Retirement money untouched
    expect(indBal.get(indKey(accounts[2]!))!).toBe(50000);
    expect(indBal.get(indKey(accounts[3]!))!).toBe(200000);
  });
});
