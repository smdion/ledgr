/**
 * Tax Optimization surface — `projection.computeTaxProjection` /
 * `computeWithdrawalStrategyComparison` / `computeRothConversionWhatIf`.
 *
 * Mirrors `withdrawal-bracket-optimizer.test.ts`: null/empty result when
 * unseeded, a real shape with a fixed seeded household, auth gating, and
 * a golden-file snapshot of the derived `TaxYearRow[]` (NOT raw engine
 * output — the snapshot is over the router's own contract so an unrelated
 * engine tweak that leaves the contract intact doesn't churn it). The
 * targeted assertions alongside it (row count, monotonic cumulative tax,
 * non-negative federal tax) are what actually guard behaviour; the
 * snapshot just catches an unintended shape change.
 *
 * The engine call here is the DETERMINISTIC projection (no RNG), so the
 * snapshot is stable run-to-run.
 */
import "./setup-mocks";
import { describe, it, expect, assert } from "vitest";
import {
  createTestCallerFor,
  seedActiveContributions,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";
import * as schema from "@/lib/db/schema-sqlite";
import { noGrowthRateToday } from "../helpers/db-harness";
import { projectionRouter } from "@/server/routers/projection";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
});

const RETIREMENT_AGE = 65;
const END_AGE = 90;

/** Same fixture shape as withdrawal-bracket-optimizer.test.ts —
 *  duplicated locally (the helper there isn't exported) to keep this file
 *  self-contained, per the convention of the single-endpoint router test
 *  files in this directory. Roth conversions ON so the Roth-related
 *  columns and the what-if procedure have something to chew on. */
function seedTaxOptHousehold(db: BetterSQLite3Database<typeof sqliteSchema>) {
  const { personId, perfAcctId } = seedStandardDataset(db);

  db.insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.05",
      annualInflation: "0.03",
      spendingRaise: "0.025",
      taxMultiplier: "1.0",
      grossUpForTaxes: true,
      withdrawalStrategy: "fixed",
      gkSkipInflationAfterLoss: true,
      enableRothConversions: true,
      enableIrmaaAwareness: true,
      enableAcaAwareness: false,
      householdSize: 2,
      filingStatus: "MFJ",
    })
    .run();
  seedFirstProfileWithRaise(db, "0.02", {
    retirementAge: RETIREMENT_AGE,
    endAge: END_AGE,
    socialSecurityMonthly: "2500",
    ssStartAge: 67,
  });

  db.insert(schema.returnRateTable)
    .values({ age: 35, rateOfReturn: "0.07" })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 65, rateOfReturn: "0.05" })
    .run();

  db.insert(schema.contributionAccounts)
    .values({
      accountType: "401k",
      taxTreatment: "pre_tax",
      employerMatchType: "none",
      isActive: true,
      personId,
      performanceAccountId: perfAcctId,
      parentCategory: "Retirement",
    })
    .run();
  seedActiveContributions(db, "20");
}

describe("projection router — computeTaxProjection", () => {
  it("no return rate: each tool says to set one, instead of the engine throwing", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      noGrowthRateToday(db);
      expect(await caller.projection.computeTaxProjection({})).toMatchObject({
        rows: [],
        notConfigured: "no_return_rate",
      });
      expect(
        await caller.projection.computeWithdrawalStrategyComparison({
          strategies: [
            { label: "A", mode: "waterfall" },
            { label: "B", mode: "bracket_filling" },
          ],
        }),
      ).toMatchObject({ strategies: [], notConfigured: "no_return_rate" });
      expect(
        await caller.projection.computeRothConversionWhatIf({
          mode: "optimize",
        }),
      ).toMatchObject({ result: null, notConfigured: "no_return_rate" });
    });
  });

  it("returns an empty result when no retirement data is seeded", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const res = await caller.projection.computeTaxProjection({});
      expect(res).toEqual({ rows: [], meta: null });
    });
  });

  it("rejects unauthenticated access", async () => {
    const { caller, cleanup } = await createTestCaller({
      user: null as never,
      expires: "",
    } as never);
    try {
      await expect(
        caller.projection.computeTaxProjection({}),
      ).rejects.toThrow();
    } finally {
      cleanup();
    }
  });

  it("returns one row per decumulation year with a monotonic cumulative tax", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);

      const res = await caller.projection.computeTaxProjection({});
      // The engine's decumulation phase spans retirementAge through
      // endAge — 26 years for 65->90.
      expect(res.rows.length).toBe(END_AGE - RETIREMENT_AGE + 1);
      expect(res.meta?.bracketsThroughYear).toBeGreaterThan(2020);

      let prevCumulative = -1;
      let prevYear = 0;
      for (const row of res.rows) {
        expect(row.federalTax).toBeGreaterThanOrEqual(0);
        expect(row.cumulativeTax).toBeGreaterThanOrEqual(prevCumulative);
        expect(row.year).toBeGreaterThan(prevYear);
        prevCumulative = row.cumulativeTax;
        prevYear = row.year;
      }
    });
  });

  // The figures that move, by name, and the ones that don't, once. The
  // 401k saves 20% of pay until 65. This household has ACA awareness off, so
  // every row is "not checked" with no "ACA lost" flag (verdict N8;
  // answer-key ret/A31, `tests/pure/advice/report/aca-irmaa-narrative.test.ts`).
  it("every TaxYearRow's figures, by name", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      const res = await caller.projection.computeTaxProjection({});
      // Headline figures first.
      expect(res.rows).toHaveLength(26);
      expect(res.rows[0]!.federalTax).toBe(189.71);
      // The brokerage holds only the 401(k)'s money over the limit, less its 12%
      // income tax, and pays the conversion's 10% tax: 3,349.42 ÷ 10%.
      expect(res.rows[0]!.income.rothConversion).toBe(33494.2);
      expect(res.rows.at(-1)!.cumulativeTax).toBe(762704.5100000001);
      expect(res.rows[0]!.niit).toBe(0);
      expect(res.rows.at(-1)!.retirementBalance).toBe(11183133.87);
      // RMDs start at 75 (2065), and each one past the need is reinvested.
      const rmdYears = res.rows.filter(
        (r) => r.income.requiredMinimumDistribution > 0,
      );
      expect(rmdYears.map((r) => r.year)[0]).toBe(2065);
      expect(rmdYears).toHaveLength(16);
      for (const r of rmdYears) expect(r.rmdExcess).toBeGreaterThan(0);
      // What holds on every row.
      for (const r of res.rows) {
        expect(r).toMatchObject({
          acaMagiHeadroom: 0,
          acaSubsidyPreserved: false,
          acaStatus: "not_checked",
          irmaaSurcharge: 0,
          qcdAmount: 0,
          rmdShortfall: 0,
          unmetNeed: 0,
          balanceByTaxType: { hsa: 0 },
        });
        expect(r.flags).not.toContain("ACA lost");
      }
      // 2057 is the claim year: Social Security from the June birth month,
      // 77,252.48 × 7/12 = 45,063.95.
      // Each year: year, age, federal tax, cumulative tax, Traditional
      // withdrawal, Roth conversion and its tax, other withdrawal, Social
      // Security and its taxable part, LTCG rate, Roth balance, retirement
      // balance, flags.
      expect(
        res.rows.map((r) => [
          r.year,
          r.age,
          r.federalTax,
          r.cumulativeTax,
          r.income.traditionalWithdrawal,
          r.income.rothConversion,
          r.rothConversionTax,
          r.income.otherWithdrawal,
          r.income.socialSecurity,
          r.taxableSocialSecurity,
          r.ltcgRate,
          r.balanceByTaxType.taxFree,
          r.retirementBalance,
          r.flags,
        ]),
      ).toEqual(
        // prettier-ignore
        [
        [2055, 65, 189.71, 3539.13, 81745.73, 33494.2, 3349.42, 0, 0, 0, 0, 35168.91, 3830385.14, ["Roth conversion"]],
        [2056, 66, 150.09, 3689.2200000000003, 83745.01, 0, 0, 0, 0, 0, 0, 36927.36, 3933972.14, []],
        [2057, 67, 0, 3689.2200000000003, 40620.84, 11789.58, 0, 0, 45063.95, 32301.04, 0, 51152.79, 4088018.87, ["Roth conversion"]],
        [2058, 68, 0, 3689.2200000000003, 8256.85, 37600.19, 0, 0, 79570.06, 41395.76, 0, 93190.63, 4283750.12, ["Roth conversion"]],
        [2059, 69, 0, 3689.2200000000003, 8065.43, 38658.13, 0, 0, 81957.16, 43146.82, 0, 138441.2, 4489468.93, ["Roth conversion"]],
        [2060, 70, 0, 3689.2200000000003, 7857.28, 39758.8, 0, 0, 84415.87, 44950.41, 0, 187110, 4705692.23, ["Roth conversion"]],
        [2061, 71, 0, 3689.2200000000003, 7631.63, 40903.74, 0, 0, 86948.35, 46808.11, 0, 239414.43, 4932963.63, ["Roth conversion"]],
        [2062, 72, 0, 3689.2200000000003, 7387.68, 42094.56, 0, 0, 89556.8, 48721.54, 0, 295584.44, 5171854.75, ["Roth conversion"]],
        [2063, 73, 0, 3689.2200000000003, 7124.59, 43332.93, 0, 0, 92243.5, 50692.38, 0, 355863.24, 5422966.67, ["Roth conversion"]],
        [2064, 74, 0, 3689.2200000000003, 6841.48, 44620.58, 0, 0, 95010.81, 52722.35, 0, 420508.01, 5686931.45, ["Roth conversion"]],
        [2065, 75, 21220.22, 40506.67, 214082.25, 129976.95, 15597.23, 0, 97861.13, 83181.96, 0.15, 578009.21, 5925755.36, ["RMD", "Roth conversion"]],
        [2066, 76, 21565.8, 78500, 218079.43, 136301.55, 16427.53, 0, 100796.97, 85677.42, 0.15, 750026.3, 6175627.96, ["RMD", "Roth conversion"]],
        [2067, 77, 21746.22, 117709.93, 220733.91, 144278.49, 17463.71, 0, 103820.88, 88247.75, 0.15, 939020.03, 6437082.89, ["RMD", "Roth conversion"]],
        [2068, 78, 21975.63, 158177.61, 223831.08, 152131.7, 18492.05, 0, 106935.5, 90895.18, 0.15, 1145709.32, 6710681.08, ["RMD", "Roth conversion"]],
        [2069, 79, 22129.96, 199947.21, 226338.25, 160903.41, 19639.64, 0, 110143.57, 93622.03, 0.15, 1371943.37, 6997009.46, ["RMD", "Roth conversion"]],
        [2070, 80, 22192.24, 243065.74, 228114.86, 170744.05, 20926.29, 0, 113447.88, 96430.7, 0.15, 1619821.79, 7296682.45, ["RMD", "Roth conversion"]],
        [2071, 81, 22000.21, 287587.5, 227810.02, 183014.66, 22521.55, 0, 116851.31, 99323.61, 0.15, 1892978.27, 7610338.71, ["RMD", "Roth conversion"]],
        [2072, 82, 21805.33, 333563.77, 227520.23, 195629.19, 24170.94, 0, 120356.85, 102303.32, 0.15, 2193037.83, 7938653.27, ["RMD", "Roth conversion"]],
        [2073, 83, 21288.99, 381058.98000000004, 224591.72, 211252.17, 26206.22, 0, 123967.56, 105372.43, 0.15, 2524504.5, 8282322.36, ["RMD", "Roth conversion"]],
        [2074, 84, 20713.85, 430133.15, 221214.35, 227704.87, 28360.32, 0, 127686.58, 108533.59, 0.15, 2889819.84, 8642082.99, ["RMD", "Roth conversion"]],
        [2075, 85, 19724.59, 480864.93000000005, 214428.5, 247958.3, 31007.19, 0, 131517.18, 111789.6, 0.15, 3294667.05, 9018690.83, ["RMD", "Roth conversion"]],
        [2076, 86, 18420.01, 533336.3500000001, 205058.73, 271199.66, 34051.41, 0, 135462.7, 115143.3, 0.15, 3744160.05, 9412937.21, ["RMD", "Roth conversion"]],
        [2077, 87, 16732.9, 587640.2600000001, 192546.25, 297999.9, 37571.01, 0, 139526.58, 118597.59, 0.15, 4244267.95, 9825643.14, ["RMD", "Roth conversion"]],
        [2078, 88, 14425.01, 643892.6300000001, 174906.99, 330355.55, 41827.36, 0, 143712.37, 122155.51, 0.15, 4803354.68, 10257647.95, ["RMD", "Roth conversion"]],
        [2079, 89, 11741.99, 702208.0200000001, 153915.61, 366504.8, 46573.4, 0, 148023.75, 125820.19, 0.15, 5428352.45, 10709836.01, ["RMD", "Roth conversion"]],
        [2080, 90, 8850.33, 762704.5100000001, 126093.9, 409939.12, 51646.16, 0, 152464.46, 129594.79, 0.15, 6130206.15, 11183133.87, ["RMD", "Roth conversion"]],
        ],
      );
    });
  });
});

describe("projection router — withdrawal routing DB fallback", () => {
  it("'Your current settings' resolves the household's persisted withdrawal_routing_mode, not a hardcoded default", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      // No client override is ever sent here (computeWithdrawalStrategyComparison's
      // input carries no decumulationDefaults) — this only proves the DB
      // value if the household's own persisted setting differs from
      // "bracket_filling" and the resolved mode reflects THAT, not the
      // schema's request-level fallback.
      db.update(schema.retirementSettings)
        .set({ withdrawalRoutingMode: "waterfall" })
        .run();

      const res = await caller.projection.computeWithdrawalStrategyComparison({
        strategies: [
          { label: "A", mode: "waterfall" },
          { label: "B", mode: "bracket_filling" },
        ],
      });
      assert(!("notConfigured" in res));
      const currentPlan = res.strategies.find(
        (s) => s.label === "Your current settings",
      );
      expect(currentPlan?.mode).toBe("waterfall");
      // The resolved order, not just the mode — the client needs this to
      // tell whether a waterfall household matches one of the named
      // presets (withdrawal-comparison.tsx's "same as your current settings"
      // annotation) rather than just sharing a routing mode.
      assert(currentPlan && "withdrawalOrder" in currentPlan);
      expect(Array.isArray(currentPlan.withdrawalOrder)).toBe(true);
      expect(currentPlan.withdrawalOrder.length).toBeGreaterThan(0);
    });
  });
});

describe("projection router — computeWithdrawalStrategyComparison", () => {
  it("scores each strategy and names the most after-tax value as baselineLabel", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      const res = await caller.projection.computeWithdrawalStrategyComparison({
        strategies: [
          {
            label: "Traditional first",
            mode: "waterfall",
            order: ["401k", "403b", "ira", "brokerage", "hsa"],
          },
          { label: "Tax-optimized", mode: "bracket_filling" },
        ],
      });
      // 2 named strategies + the server's own "Your current settings" baseline
      // row (the household's real resolved defaults, scored the same way —
      // see computeWithdrawalStrategyComparison's docblock).
      expect(res.strategies).toHaveLength(3);
      expect(
        res.strategies.some((s) => s.label === "Your current settings"),
      ).toBe(true);
      for (const s of res.strategies) {
        expect(s.lifetimeTax).toBeGreaterThanOrEqual(0);
        expect(s.afterTaxValue).toBeGreaterThan(0);
        expect(s).toHaveProperty("terminalByTaxType");
        expect(s).toHaveProperty("failureYear");
      }
      const held = res.strategies.filter((s) => s.failureYear === null);
      const pool = held.length > 0 ? held : res.strategies;
      const most = Math.max(...pool.map((s) => s.afterTaxValue));
      const best = res.strategies.find((s) => s.label === res.baselineLabel);
      expect(best!.afterTaxValue).toBeGreaterThanOrEqual(most - 50);
    });
  });

  it("bracket_filling never costs more lifetime tax than naive traditional-first", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      const res = await caller.projection.computeWithdrawalStrategyComparison({
        strategies: [
          {
            label: "trad-first",
            mode: "waterfall",
            order: ["401k", "403b", "ira", "brokerage", "hsa"],
          },
          { label: "optimized", mode: "bracket_filling" },
        ],
      });
      const tradFirst = res.strategies.find((s) => s.label === "trad-first")!;
      const optimized = res.strategies.find((s) => s.label === "optimized")!;
      // Tax-optimized routing never loses to naive on LIFETIME tax.
      // `<=` with tolerance, not `<` — some balance mixes legitimately tie.
      expect(optimized.lifetimeTax).toBeLessThanOrEqual(
        tradFirst.lifetimeTax + 1e-6,
      );
    });
  });
});

describe("projection router — computeRothConversionWhatIf", () => {
  it("optimize mode delegates to optimizeRothBracketTarget (candidates sorted by after-tax value)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);
      const res = await caller.projection.computeRothConversionWhatIf({
        mode: "optimize",
      });
      expect(res.mode).toBe("optimize");
      expect(res.result).not.toBeNull();
      const r = res.result as {
        recommendedTarget: number | null;
        currentTarget: number | null;
        candidates: { target: number; afterTaxValue: number }[];
      };
      expect(r.candidates.length).toBeGreaterThan(0);
      // Values within $50 tie, and a tie ranks the current target first.
      for (let i = 1; i < r.candidates.length; i++) {
        expect(r.candidates[i]!.afterTaxValue).toBeLessThanOrEqual(
          r.candidates[i - 1]!.afterTaxValue + 50,
        );
      }
    });
  });

  it("explicit mode returns a before/after with a sane break-even and bounded conversions", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedTaxOptHousehold(db);

      // Baseline projection to learn the horizon + starting Traditional balance.
      const base = await caller.projection.computeTaxProjection({});
      const firstYear = base.rows[0]!.year;
      const lastYear = base.rows[base.rows.length - 1]!.year;
      const startingTraditional = base.rows[0]!.balanceByTaxType.preTax;

      const res = await caller.projection.computeRothConversionWhatIf({
        mode: "explicit",
        conversionTargets: [{ year: firstYear, targetRate: 0.24 }],
      });
      expect(res.mode).toBe("explicit");
      const r = res.result as {
        perYear: { year: number; conversionAmount: number }[];
        breakEvenYear: number | null;
        lifetimeTaxWith: number;
        lifetimeTaxWithout: number;
      };
      expect(r.perYear.length).toBeGreaterThan(0);

      if (r.breakEvenYear !== null) {
        expect(r.breakEvenYear).toBeGreaterThanOrEqual(firstYear);
        expect(r.breakEvenYear).toBeLessThanOrEqual(lastYear);
      }

      const totalConverted = r.perYear.reduce(
        (s, y) => s + y.conversionAmount,
        0,
      );
      // Can't convert more Traditional than existed at the start (+ growth
      // that lands in Traditional along the way — generous 3x headroom).
      expect(totalConverted).toBeLessThanOrEqual(startingTraditional * 3);
      expect(r.lifetimeTaxWith).toBeGreaterThanOrEqual(0);
      expect(r.lifetimeTaxWithout).toBeGreaterThanOrEqual(0);
    });
  });
});
