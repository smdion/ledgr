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
    socialSecurityPia: "2500",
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
      // income tax, and pays the conversion's 10% tax: 3,220.68 ÷ 10%.
      expect(res.rows[0]!.income.rothConversion).toBe(32206.8);
      expect(res.rows.at(-1)!.cumulativeTax).toBe(762559);
      expect(res.rows[0]!.niit).toBe(0);
      expect(res.rows.at(-1)!.retirementBalance).toBe(11183675.14);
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
        [2055, 65, 189.71, 3410.39, 81745.73, 32206.8, 3220.68, 0, 0, 0, 0, 33817.14, 3830538.77, ["Roth conversion"]],
        [2056, 66, 150.09, 3560.48, 83745.01, 0, 0, 0, 0, 0, 0, 35508, 3934133.45, []],
        [2057, 67, 0, 3560.48, 40620.84, 11789.58, 0, 0, 45063.95, 32301.04, 0, 49662.46, 4088188.24, ["Roth conversion"]],
        [2058, 68, 0, 3560.48, 8256.85, 37600.19, 0, 0, 79570.06, 41395.76, 0, 91625.78, 4283927.96, ["Roth conversion"]],
        [2059, 69, 0, 3560.48, 8065.43, 38658.13, 0, 0, 81957.16, 43146.82, 0, 136798.11, 4489655.66, ["Roth conversion"]],
        [2060, 70, 0, 3560.48, 7857.28, 39758.8, 0, 0, 84415.87, 44950.41, 0, 185384.76, 4705888.3, ["Roth conversion"]],
        [2061, 71, 0, 3560.48, 7631.63, 40903.74, 0, 0, 86948.35, 46808.11, 0, 237602.93, 4933169.51, ["Roth conversion"]],
        [2062, 72, 0, 3560.48, 7387.68, 42094.56, 0, 0, 89556.8, 48721.54, 0, 293682.36, 5172070.92, ["Roth conversion"]],
        [2063, 73, 0, 3560.48, 7124.59, 43332.93, 0, 0, 92243.5, 50692.38, 0, 353866.05, 5423193.64, ["Roth conversion"]],
        [2064, 74, 0, 3560.48, 6841.48, 44620.58, 0, 0, 95010.81, 52722.35, 0, 418410.96, 5687169.77, ["Roth conversion"]],
        [2065, 75, 21231.62, 40377.94, 214177.19, 129882.01, 15585.84, 0, 97861.13, 83181.96, 0.15, 575707.62, 5926005.58, ["RMD", "Roth conversion"]],
        [2066, 76, 21578.21, 78371.21, 218182.89, 136198.09, 16415.06, 0, 100796.97, 85677.42, 0.15, 747501, 6175890.76, ["RMD", "Roth conversion"]],
        [2067, 77, 21759.71, 117581.03, 220846.34, 144166.06, 17450.11, 0, 103820.88, 88247.75, 0.15, 936250.41, 6437358.93, ["RMD", "Roth conversion"]],
        [2068, 78, 21990.37, 158048.53999999998, 223953.97, 152008.81, 18477.14, 0, 106935.5, 90895.18, 0.15, 1142672.18, 6710971.1, ["RMD", "Roth conversion"]],
        [2069, 79, 22146.11, 199817.87, 226472.79, 160768.87, 19623.22, 0, 110143.57, 93622.03, 0.15, 1368613.1, 6997314.26, ["RMD", "Roth conversion"]],
        [2070, 80, 22209.95, 242936.02, 228262.42, 170596.49, 20908.2, 0, 113447.88, 96430.7, 0.15, 1616170.07, 7297002.89, ["RMD", "Roth conversion"]],
        [2071, 81, 22019.57, 287457.27999999997, 227971.34, 182853.34, 22501.69, 0, 116851.31, 99323.61, 0.15, 1888974.58, 7610675.7, ["RMD", "Roth conversion"]],
        [2072, 82, 21826.64, 333432.91, 227697.85, 195451.57, 24148.99, 0, 120356.85, 102303.32, 0.15, 2188647.46, 7939007.78, ["RMD", "Roth conversion"]],
        [2073, 83, 21312.39, 380927.31999999995, 224786.66, 211057.23, 26182.02, 0, 123967.56, 105372.43, 0.15, 2519689.92, 8282695.43, ["RMD", "Roth conversion"]],
        [2074, 84, 20739.72, 430000.48, 221430, 227489.22, 28333.44, 0, 127686.58, 108533.59, 0.15, 2884538.1, 8642475.78, ["RMD", "Roth conversion"]],
        [2075, 85, 19753.12, 480731, 214666.25, 247720.55, 30977.4, 0, 131517.18, 111789.6, 0.15, 3288871.58, 9019104.58, ["RMD", "Roth conversion"]],
        [2076, 86, 18451.55, 533200.86, 205321.51, 270936.88, 34018.31, 0, 135462.7, 115143.3, 0.15, 3737798.88, 9413373.28, ["RMD", "Roth conversion"]],
        [2077, 87, 16767.85, 587502.84, 192837.5, 297708.65, 37534.13, 0, 139526.58, 118597.59, 0.15, 4237282.91, 9826103.04, ["RMD", "Roth conversion"]],
        [2078, 88, 14463.58, 643752.83, 175228.43, 330034.11, 41786.41, 0, 143712.37, 122155.51, 0.15, 4795682.87, 10258133.34, ["RMD", "Roth conversion"]],
        [2079, 89, 11777.83, 702065.69, 154274.06, 366146.35, 46535.03, 0, 148023.75, 125820.19, 0.15, 5419920.68, 10710348.33, ["RMD", "Roth conversion"]],
        [2080, 90, 8890.13, 762559, 126491.86, 409541.16, 51603.18, 0, 152464.46, 129594.79, 0.15, 6120934.93, 11183675.14, ["RMD", "Roth conversion"]],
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
