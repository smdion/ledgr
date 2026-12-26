/**
 * routeForMode's last-resort allowance: money whose penalty the household
 * allows is drawn only for what every other source can't cover.
 */
import { describe, it, expect } from "vitest";
import { routeForMode } from "@/lib/pure/engine/withdrawal-routing";
import {
  makeDecumulationConfig,
  TEST_BRACKETS,
} from "../fixtures/engine-fixtures";
import type { AccountCategory } from "@/lib/config/account-types";
import type { AccountBalances } from "@/lib/pure/accounts/account-balances.types";
import type { EligibilityRecord } from "@/lib/pure/accounts/eligibility";
import { noHeldRanking, noPortfolioMoney } from "../fixtures/no-held-ledger";
import {
  LTCG,
  allowedAccountEligibility,
  lockedBalances,
  slotFor,
} from "./withdrawal-routing-helpers";

// ---------------------------------------------------------------------------
// routeForMode (penalty-allowance override as true last resort)
// ---------------------------------------------------------------------------

describe("routeForMode (R44 — true last-resort for R41-allowed penalty exposure)", () => {
  it("never touches the allowed account when the household is genuinely solvent without it", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 100000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      20000, // well within brokerage's 60000 alone
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      allowedAccountEligibility(),
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(20000);
    expect(result.unmetNeed ?? 0).toBe(0);
  });

  it("draws from the allowed account ONLY for the genuine residual once every other source is exhausted", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 100000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      90000, // exceeds brokerage's 60000 alone by 30000
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      allowedAccountEligibility(),
      noPortfolioMoney(),
    );
    // Every non-allowed dollar (brokerage) drawn first...
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(60000);
    // ...and the allowed 401k covers exactly the residual, nothing more.
    expect(slotFor(result.slots, "401k")?.withdrawal).toBe(30000);
    expect(result.unmetNeed ?? 0).toBe(0);
  });

  it("leaves a real shortfall (doesn't over-draw the allowed account) when even it can't cover the need", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 20000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    };
    const eligibility: EligibilityRecord = {
      ...allowedAccountEligibility(),
      totalPenaltyExposed: 20000,
      penaltyExposedTrad: {
        "401k": 20000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
      penaltyExposedTotal: {
        "401k": 20000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      100000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(60000);
    expect(slotFor(result.slots, "401k")?.withdrawal).toBe(20000);
    // 100000 - 60000 - 20000 = 20000 genuinely unmet.
    expect(result.unmetNeed).toBeCloseTo(20000, 2);
    expect(result.penaltyAvoidedShortfall ?? 0).toBe(0); // nothing was STILL excluded (all was allowed)
  });

  it("conservation: total drawn across both passes equals the target exactly (no dollars invented, lost, or double-counted)", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 100000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 60000, basis: 30000 },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const twoPass = routeForMode(
      90000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      allowedAccountEligibility(),
      noPortfolioMoney(),
    );
    const totalDrawn = twoPass.slots.reduce((s, sl) => s + sl.withdrawal, 0);
    expect(totalDrawn).toBeCloseTo(90000, 2);

    // NOT the right invariant to test here: comparing against one
    // waterfall dispatch of 90000 over `balances` (a single dispatch with
    // the allowed money reachable from the start). That single dispatch
    // drains 401k FIRST (it's first in withdrawalOrder) before ever
    // touching brokerage — which is exactly the bug this function
    // exists to fix, not a correct reference to match. There is no
    // single-dispatch equivalent of "prefer non-allowed sources, allowed
    // money only for the true residual" by construction — that preference
    // is inherently two-tier. The "draws from the allowed account ONLY for
    // the genuine residual" test above is the real behavioral assertion;
    // this test only checks that splitting the draw into two dispatches
    // doesn't itself lose or duplicate money.
  });

  it("bracket_filling mode: the residual pass can push further into the next bracket", () => {
    const balances: AccountBalances = {
      "401k": { structure: "roth_traditional", traditional: 400000, roth: 0 },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
      hsa: { structure: "single_bucket", balance: 0 },
      brokerage: { structure: "basis_tracking", balance: 20000, basis: 10000 },
    };
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "bracket_filling",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
      withdrawalTaxPreference: {
        "401k": "traditional",
        "403b": null,
        ira: null,
        hsa: null,
        brokerage: null,
      } as Record<AccountCategory, "traditional" | "roth" | null>,
    });
    const eligibility: EligibilityRecord = {
      ...allowedAccountEligibility(),
      totalPenaltyExposed: 400000,
      penaltyExposedTrad: {
        "401k": 400000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
      penaltyExposedTotal: {
        "401k": 400000,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0,
      },
    };
    // Need exceeds brokerage entirely -> forces the residual into the
    // allowed (penalty-exposed) 401k.
    const result = routeForMode(
      60000,
      config,
      balances,
      {
        taxBrackets: TEST_BRACKETS,
        rothBracketTarget: 0.12,
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    const total = (result.slots ?? []).reduce((s, sl) => s + sl.withdrawal, 0);
    expect(total).toBeCloseTo(60000, 2);
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBeGreaterThan(0);
  });

  it("every existing non-allowance fixture stays on the single-pass path (hasLastResortAllowance false)", () => {
    // lockedBalances() has NO allowance (StillExcluded === full exposure) —
    // this must behave byte-identically to the pre-allowance path.
    const { balances, eligibility } = lockedBalances();
    const config = makeDecumulationConfig({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
    });
    const result = routeForMode(
      20000,
      config,
      balances,
      {
        ltcgBrackets: LTCG,
        taxableSS: 0,
        ranking: noHeldRanking(balances, 2030),
      },
      eligibility,
      noPortfolioMoney(),
    );
    expect(slotFor(result.slots, "401k")?.withdrawal ?? 0).toBe(0);
    expect(slotFor(result.slots, "brokerage")?.withdrawal).toBe(20000);
  });
});
