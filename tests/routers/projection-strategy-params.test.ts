/**
 * Cross-layer consistency check for withdrawal-strategy defaults.
 *
 * buildStrategyParams (lib/pure/retirement/projection-settings.ts) and
 * WITHDRAWAL_STRATEGY_CONFIG (lib/config/withdrawal-strategies.ts) each
 * independently fall back to a "default" value when the user hasn't
 * configured one. They're two layers of the same fact and previously
 * diverged silently — the endowment strategy's rollingYears default was 10
 * server-side (and in the engine) but 5 in the UI config, with nothing to
 * catch the mismatch.
 *
 * These assertions use literal expected values, not the shared constants
 * the fix introduced — importing DEFAULT_ENDOWMENT_ROLLING_YEARS into both
 * sides of the comparison would make this test pass trivially even if one
 * layer reverted to a hardcoded literal.
 */
import { describe, it, expect, vi } from "vitest";

// buildStrategyParams is a pure function of its `settings` argument — it
// doesn't touch the DB — but _shared.ts also imports `* as schema` for
// other exports in the same module, which pulls in the dialect-switching
// schema.ts. Stub it out rather than requiring a real DB connection/dialect
// resolution just to import one pure function.
vi.mock("@/lib/db/schema", () => ({}));

import {
  buildStrategyParams,
  resolveSsStartAgeBaseline,
} from "@/lib/pure/retirement/projection-settings";
import {
  getAllStrategyKeys,
  getStrategyDefaults,
  WITHDRAWAL_STRATEGY_CONFIG,
} from "@/lib/config/withdrawal-strategies";

const noOverrides = {
  gkUpperGuardrail: null,
  gkLowerGuardrail: null,
  gkIncreasePct: null,
  gkDecreasePct: null,
  gkSkipInflationAfterLoss: false,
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

describe("buildStrategyParams reads each param field's own column", () => {
  it("every strategy's defaults with nothing stored, VPW included", () => {
    const params = buildStrategyParams({});
    for (const key of getAllStrategyKeys()) {
      if (WITHDRAWAL_STRATEGY_CONFIG[key].paramFields.length === 0) continue;
      expect(params[key]).toEqual(getStrategyDefaults(key));
    }
    expect(params.vpw).toMatchObject({
      cap: 0.1,
      endAge: 100,
      stockReturn: 0.05,
      bondReturn: 0.019,
      ssInAmount: false,
    });
  });

  it("stored columns win — numbers parsed, the Social Security switches as booleans", () => {
    const params = buildStrategyParams({
      cpWithdrawalPercent: "0.045",
      cpSsInAmount: true,
      vdSsInAmount: false,
      vpwCap: "0.08",
      vpwEndAge: 95,
      vpwSsInAmount: null,
    });
    expect(params.constant_percentage).toMatchObject({
      withdrawalPercent: 0.045,
      ssInAmount: true,
    });
    expect(params.vanguard_dynamic!.ssInAmount).toBe(false);
    expect(params.vpw).toMatchObject({
      cap: 0.08,
      endAge: 95,
      ssInAmount: false,
    });
  });

  it("every param field names a real retirement_settings column", async () => {
    const { retirementSettings } = await import("@/lib/db/pg/retirement");
    for (const meta of Object.values(WITHDRAWAL_STRATEGY_CONFIG))
      for (const f of meta.paramFields)
        expect(Object.keys(retirementSettings)).toContain(f.column);
  });
});

describe("withdrawal-strategy defaults agree across layers", () => {
  const serverDefaults = buildStrategyParams(noOverrides);

  it("endowment: rollingYears matches", () => {
    expect(serverDefaults.endowment!.rollingYears).toBe(10);
    expect(getStrategyDefaults("endowment").rollingYears).toBe(10);
  });

  it("endowment: withdrawalPercent and floorPercent match", () => {
    expect(serverDefaults.endowment!.withdrawalPercent).toBe(0.05);
    expect(serverDefaults.endowment!.floorPercent).toBe(0.9);
    expect(getStrategyDefaults("endowment").withdrawalPercent).toBe(0.05);
    expect(getStrategyDefaults("endowment").floorPercent).toBe(0.9);
  });

  it("constant_percentage: withdrawalPercent and floorPercent match", () => {
    expect(serverDefaults.constant_percentage!.withdrawalPercent).toBe(0.05);
    expect(serverDefaults.constant_percentage!.floorPercent).toBe(0.9);
    expect(getStrategyDefaults("constant_percentage").withdrawalPercent).toBe(
      0.05,
    );
    expect(getStrategyDefaults("constant_percentage").floorPercent).toBe(0.9);
  });

  it("vanguard_dynamic: basePercent, ceilingPercent, floorPercent match", () => {
    expect(serverDefaults.vanguard_dynamic!.basePercent).toBe(0.05);
    expect(serverDefaults.vanguard_dynamic!.ceilingPercent).toBe(0.05);
    expect(serverDefaults.vanguard_dynamic!.floorPercent).toBe(0.025);
    const cfg = getStrategyDefaults("vanguard_dynamic");
    expect(cfg.basePercent).toBe(0.05);
    expect(cfg.ceilingPercent).toBe(0.05);
    expect(cfg.floorPercent).toBe(0.025);
  });
});

describe("resolveSsStartAgeBaseline", () => {
  it("one person: their start age", () => {
    expect(resolveSsStartAgeBaseline([{ ssStartAge: 68 }])).toBe(68);
  });

  it("two people: the earliest start age, whoever's it is", () => {
    expect(
      resolveSsStartAgeBaseline([{ ssStartAge: 65 }, { ssStartAge: 62 }]),
    ).toBe(62);
    expect(
      resolveSsStartAgeBaseline([{ ssStartAge: 67 }, { ssStartAge: 70 }]),
    ).toBe(67);
  });
});
