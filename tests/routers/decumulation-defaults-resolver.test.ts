/**
 * `buildDecumulationDefaults` — the single resolver every projection-router
 * consumer goes through to turn a `retirement_settings` row into the
 * engine's `decumulationDefaults`: the saved `withdrawalOrder` and
 * `withdrawalSplits`, else the config default.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { shippedTaxTables } from "../helpers/tax-data";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import {
  decumulationOverrideArraySchema,
  storedWithdrawalSplitsSchema,
} from "@/lib/pure/engine/types";
import {
  getDefaultDecumulationOrder,
  DEFAULT_WITHDRAWAL_SPLITS,
} from "@/lib/config/account-types";

const NULL_STRATEGY_PARAMS = {
  gkUpperGuardrail: null,
  gkLowerGuardrail: null,
  gkIncreasePct: null,
  gkDecreasePct: null,
  gkSkipInflationAfterLoss: true,
  sdAnnualDeclineRate: null,
  cpWithdrawalPercent: null,
  cpFloorPercent: null,
  enWithdrawalPercent: null,
  enRollingYears: null,
  enFloorPercent: null,
  vdBasePercent: null,
  vdCeilingPercent: null,
  vdFloorPercent: null,
  rmdMultiplier: null,
};

function makeSettings(overrides: Record<string, unknown> = {}) {
  return {
    ...NULL_STRATEGY_PARAMS,
    fiRate: 0.04,
    withdrawalStrategy: "fixed",
    withdrawalRoutingMode: "bracket_filling",
    ...overrides,
  } as Parameters<typeof buildDecumulationDefaults>[0];
}

const RATES: Parameters<typeof buildDecumulationDefaults>[1] = {
  traditionalFallbackRate: 0.22,
  roth: 0,
  brokerage: 0.15,
  taxDataYear: 2026,
  ...shippedTaxTables(2026),
};

describe("buildDecumulationDefaults — withdrawalOrder / withdrawalSplits resolution", () => {
  it("falls back to the config default when the settings hold none", () => {
    const out = buildDecumulationDefaults(makeSettings(), RATES);
    expect(out.withdrawalOrder).toEqual(getDefaultDecumulationOrder());
    expect(out.withdrawalSplits).toEqual(DEFAULT_WITHDRAWAL_SPLITS);
  });

  it("uses the persisted settings value", () => {
    const persistedOrder = ["brokerage", "401k", "403b", "ira", "hsa"];
    const persistedSplits = {
      "401k": 0.5,
      "403b": 0,
      ira: 0.2,
      hsa: 0,
      brokerage: 0.3,
    };
    const out = buildDecumulationDefaults(
      makeSettings({
        withdrawalOrder: persistedOrder,
        withdrawalSplits: persistedSplits,
      }),
      RATES,
    );
    expect(out.withdrawalOrder).toEqual(persistedOrder);
    expect(out.withdrawalSplits).toEqual(persistedSplits);
  });

  it("treats a NULL settings column as absent (config default, not a crash)", () => {
    const out = buildDecumulationDefaults(
      makeSettings({ withdrawalOrder: null, withdrawalSplits: null }),
      RATES,
    );
    expect(out.withdrawalOrder).toEqual(getDefaultDecumulationOrder());
    expect(out.withdrawalSplits).toEqual(DEFAULT_WITHDRAWAL_SPLITS);
  });
});

describe("the withdrawal settings' one schema", () => {
  it("drops a tax-preference key that names no account category, never refusing it", () => {
    const [override] = decumulationOverrideArraySchema.parse([
      {
        year: 2040,
        withdrawalTaxPreference: { ira: "traditional", x: "roth" },
      },
    ]);
    expect(override!.withdrawalTaxPreference).toEqual({ ira: "traditional" });
  });

  it("takes partial saved splits, a category left out at 0%", () => {
    expect(
      storedWithdrawalSplitsSchema.parse({ ira: 0.5, brokerage: 0.5 }),
    ).toEqual({ "401k": 0, "403b": 0, ira: 0.5, hsa: 0, brokerage: 0.5 });
  });
});
