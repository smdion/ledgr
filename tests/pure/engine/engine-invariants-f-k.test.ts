/**
 * Property invariants of the projection engine: groups F to K and the
 * category boundary. FAST_CHECK_NUM_RUNS and FAST_CHECK_SEED apply as in
 * engine-invariants.test.ts.
 */
import { makeAccumulationDefaults } from "../fixtures/engine-fixtures";
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { calculateProjection } from "@/lib/pure/engine";
import { reachesAgeRule } from "@/lib/pure/household/age";
import type {
  ProjectionInput,
  EngineDecumulationYear,
  EngineAccumulationYear,
} from "@/lib/pure/engine/types";
import { getTraditionalBalance } from "@/lib/pure/accounts/account-balance";
import { capsFromBaseLimits, withCapsAge } from "../../helpers/irs-limit-caps";
import { shippedTaxTables } from "../../helpers/tax-data";
import {
  AS_OF,
  arbitraryInput,
  arbitraryRetiredInput,
  arbitraryRmdInput,
  makeInput,
  withAccountsAndSpecs,
  withRothConversions,
} from "../fixtures/engine-arbitraries";
import { EPSILON, NUM_RUNS } from "./engine-invariants-helpers";

// ---------------------------------------------------------------------------
// Money conservation (group K)
// ---------------------------------------------------------------------------

type ConservationMiss = {
  year: number;
  account: string;
  /** What the account's own flows don't explain: end − (start +
   *  contribution + match + growth − withdrawal). */
  unexplained: number;
  /** The year's money moved between accounts that this account takes. */
  moved: number;
};

/** Every account's year checked against its own flows: end = start +
 *  contributions + employer match + growth − withdrawals (the early-
 *  withdrawal penalty is paid out of the gross withdrawal) ± money moved
 *  between accounts: an RMD or Social Security past the need reinvested in
 *  the retirement brokerage, a Roth conversion out of Traditional into Roth and its tax
 *  out of the brokerage, and the dust cleared when the money runs out.
 *  Moves are year totals, so each tax type's
 *  accounts are checked together where a move spreads over several. */
function conservationMisses(input: ProjectionInput): ConservationMiss[] {
  const misses: ConservationMiss[] = [];
  const keyOf = (a: { name: string; taxType: string }) =>
    `${a.name} ${a.taxType}`;
  const previous = new Map(
    (input.individualAccounts ?? []).map((a) => [keyOf(a), a.startingBalance]),
  );
  for (const y of calculateProjection(input).projectionByYear) {
    const retired = y.phase === "decumulation";
    const conversion = retired ? y.rothConversionAmount : 0;
    const reinvested = retired
      ? y.reinvested.rmd + y.reinvested.socialSecurity
      : (y.rmd?.reinvested ?? 0);
    const conversionTax = retired ? y.rothConversionTaxCost : 0;
    const movedInto: Record<string, number> = {
      preTax: -conversion,
      taxFree: conversion,
      afterTax: reinvested - conversionTax,
      hsa: 0,
    };
    const byTaxType = new Map<string, number>();
    for (const a of y.individualAccountBalances) {
      const key = keyOf(a);
      const unexplained =
        a.balance -
        ((previous.get(key) ?? 0) +
          a.contribution +
          a.employerMatch +
          a.growth -
          (a.draw?.withdrawal ?? 0));
      previous.set(key, a.balance);
      // The year the money runs out, under $1 left in total is cleared
      // (cleanupDust, balance-deduction.ts): not a flow of the account's.
      if (y.allAccountsBalance === 0 && unexplained < 0 && unexplained > -1)
        continue;
      byTaxType.set(a.taxType, (byTaxType.get(a.taxType) ?? 0) + unexplained);
      if ((movedInto[a.taxType] ?? 0) === 0 && Math.abs(unexplained) > EPSILON)
        misses.push({ year: y.year, account: key, unexplained, moved: 0 });
    }
    for (const [taxType, unexplained] of byTaxType) {
      const moved = movedInto[taxType] ?? 0;
      if (moved !== 0 && Math.abs(unexplained - moved) > EPSILON)
        misses.push({
          year: y.year,
          account: `every ${taxType} account`,
          unexplained,
          moved,
        });
    }
  }
  return misses;
}

describe("engine invariants", () => {
  // -------------------------------------------------------------------------
  // Group F: Roth conversion invariants
  // -------------------------------------------------------------------------

  describe("F: Roth conversion invariants", () => {
    it("10 — Roth conversion amount ≤ available traditional balance", () => {
      // Roth conversions happen automatically when filingStatus is set and bracket room exists
      const input = makeInput({
        currentAge: 67,
        retirementYear: AS_OF.getFullYear() - 2,
        projectionEndYear: AS_OF.getFullYear() + 18,
        currentSalary: 0,
        filingStatus: "MFJ",
        birthYear: 1958,
        startingBalances: {
          preTax: 500000,
          taxFree: 100000,
          afterTax: 200000,
          afterTaxBasis: 120000,
          hsa: 30000,
        },
        startingAccountBalances: {
          "401k": {
            structure: "roth_traditional",
            traditional: 400000,
            roth: 100000,
          },
          "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
          hsa: { structure: "single_bucket", balance: 30000 },
          ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
          brokerage: {
            structure: "basis_tracking",
            balance: 200000,
            basis: 120000,
          },
        },
        annualExpenses: 60000,
        decumulationAnnualExpenses: 60000,
      });
      const result = calculateProjection(input);
      for (const year of result.projectionByYear) {
        if (year.phase !== "decumulation") continue;
        if (year.rothConversionAmount <= 0) continue;
        // Invariant: conversion is non-negative
        expect(year.rothConversionAmount).toBeGreaterThanOrEqual(0);
        // Conversion tax cost must be non-negative
        expect(year.rothConversionTaxCost).toBeGreaterThanOrEqual(0);
        // Conversion amount shouldn't exceed the full remaining traditional (approximate)
        const trad401k = getTraditionalBalance(year.balanceByAccount["401k"]);
        const tradIra = getTraditionalBalance(year.balanceByAccount["ira"]);
        const trad403b = getTraditionalBalance(year.balanceByAccount["403b"]);
        const tradTotal = trad401k + tradIra + trad403b;
        expect(year.rothConversionAmount).toBeLessThanOrEqual(
          tradTotal + year.totalTraditionalWithdrawal + EPSILON,
        );
      }
    });

    it("11 — Roth conversion tax cost ≤ conversion amount × max marginal rate (50%)", () => {
      const input = makeInput({
        currentAge: 67,
        retirementYear: AS_OF.getFullYear() - 2,
        projectionEndYear: AS_OF.getFullYear() + 18,
        currentSalary: 0,
        filingStatus: "Single",
        birthYear: 1958,
        startingBalances: {
          preTax: 600000,
          taxFree: 50000,
          afterTax: 150000,
          afterTaxBasis: 90000,
          hsa: 20000,
        },
        startingAccountBalances: {
          "401k": {
            structure: "roth_traditional",
            traditional: 500000,
            roth: 50000,
          },
          "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
          hsa: { structure: "single_bucket", balance: 20000 },
          ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
          brokerage: {
            structure: "basis_tracking",
            balance: 150000,
            basis: 90000,
          },
        },
        annualExpenses: 50000,
        decumulationAnnualExpenses: 50000,
      });
      const result = calculateProjection(input);
      for (const year of result.projectionByYear) {
        if (year.phase !== "decumulation") continue;
        if (year.rothConversionAmount <= 0) continue;
        // No real tax rate exceeds 50% for ordinary income
        const maxRate = 0.5;
        expect(year.rothConversionTaxCost).toBeLessThanOrEqual(
          year.rothConversionAmount * maxRate + EPSILON,
        );
      }
    });
  });

  // -------------------------------------------------------------------------
  // Group G: IRMAA / ACA invariants
  // -------------------------------------------------------------------------

  describe("G: IRMAA and ACA invariants", () => {
    it("12 — IRMAA cost is zero when age < 65", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          // Force IRMAA awareness on
          const inputWithIrmaa: ProjectionInput = {
            ...input,
            enableIrmaaAwareness: true,
          };
          const result = calculateProjection(inputWithIrmaa);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            if (year.age < 65) {
              expect(year.irmaaCost).toBe(0);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    // Medicare ends the credit only for the person on it, so the check is
    // skipped only when everyone is 65+ (answer-key ret/A32,
    // `tests/pure/engine/answer-key-aca.test.ts`).
    it("13 — ACA isn't checked, and has no headroom, once everyone is 65+", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const inputWithAca: ProjectionInput = {
            ...input,
            enableAcaAwareness: true,
          };
          const result = calculateProjection(inputWithAca);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            const birthYears = input.perPersonBirthYears ?? [];
            const everyone65 =
              birthYears.length > 0
                ? birthYears.every((by) =>
                    reachesAgeRule(by, "medicare", year.year),
                  )
                : year.age >= 65;
            if (everyone65) {
              expect(year.acaStatus).toBe("not_checked");
              expect(year.acaMagiHeadroom).toBe(0);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("25 — the IRMAA cap lowers the first conversion it changes, never raises it", () => {
      // Both runs match until the cap first binds; later years differ by the
      // balance it left, so a lifetime total can come out higher.
      const base = makeInput({
        currentAge: 68,
        retirementYear: AS_OF.getFullYear() - 3,
        projectionEndYear: AS_OF.getFullYear() + 17,
        currentSalary: 0,
        enableIrmaaAwareness: true,
        startingBalances: {
          preTax: 780000,
          taxFree: 120000,
          afterTax: 50000,
          afterTaxBasis: 25000,
          hsa: 20000,
        },
        startingAccountBalances: {
          "401k": {
            structure: "roth_traditional",
            traditional: 700000,
            roth: 100000,
          },
          "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
          hsa: { structure: "single_bucket", balance: 20000 },
          ira: {
            structure: "roth_traditional",
            traditional: 80000,
            roth: 20000,
          },
          brokerage: {
            structure: "basis_tracking",
            balance: 50000,
            basis: 25000,
          },
        },
        filingStatus: "MFJ",
        birthYear: 1957,
        socialSecurityAnnual: 36000,
        ssStartAge: 67,
      });
      const converted = (aware: boolean) =>
        calculateProjection(
          withRothConversions({ ...base, irmaaAwareRothConversions: aware }),
        ).projectionByYear.map((y) =>
          y.phase === "decumulation" ? y.rothConversionAmount : 0,
        );
      const uncapped = converted(false);
      const capped = converted(true);
      expect(uncapped.some((amount) => amount > 0)).toBe(true);
      const first = capped.findIndex(
        (amount, i) => Math.abs(amount - uncapped[i]!) > EPSILON,
      );
      expect(first, "the cap binds in some year").toBeGreaterThanOrEqual(0);
      expect(capped[first]!).toBeLessThan(uncapped[first]!);
    });
  });

  // -------------------------------------------------------------------------
  // Group H: Guyton-Klinger invariants
  // -------------------------------------------------------------------------

  describe("H: Guyton-Klinger invariants", () => {
    it("14 — G-K spending never drops below (1 - decreasePercent)^N × initial spending", () => {
      // With G-K guardrails, spending can decrease at most `decreasePercent` per trigger.
      // The cumulative floor is bounded by repeated application.
      const decreasePercent = 0.1;
      const input = makeInput({
        currentAge: 66,
        retirementYear: AS_OF.getFullYear() - 1,
        projectionEndYear: AS_OF.getFullYear() + 29,
        currentSalary: 0,
        annualExpenses: 80000,
        decumulationAnnualExpenses: 80000,
        returnRates: [{ label: "5%", rate: 0.05 }], // modest returns to trigger guardrails
        startingBalances: {
          preTax: 550000,
          taxFree: 150000,
          afterTax: 50000,
          afterTaxBasis: 30000,
          hsa: 20000,
        },
        startingAccountBalances: {
          "401k": {
            structure: "roth_traditional",
            traditional: 500000,
            roth: 100000,
          },
          "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
          hsa: { structure: "single_bucket", balance: 20000 },
          ira: {
            structure: "roth_traditional",
            traditional: 50000,
            roth: 50000,
          },
          brokerage: {
            structure: "basis_tracking",
            balance: 50000,
            basis: 30000,
          },
        },
        decumulationDefaults: {
          withdrawalRate: 0.04,
          withdrawalRoutingMode: "waterfall",
          withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
          withdrawalSplits: {
            "401k": 0.35,
            "403b": 0,
            ira: 0.25,
            brokerage: 0.3,
            hsa: 0.1,
          },
          withdrawalTaxPreference: {
            "401k": "traditional",
            ira: "traditional",
          },
          distributionTaxRates: {
            rothBracketOverlay: true,
            ...shippedTaxTables(),
            traditionalFallbackRate: 0.22,
            roth: 0,
            hsa: 0,
            brokerage: 0.15,
          },
          withdrawalStrategy: "guyton_klinger",
          strategyParams: {
            guyton_klinger: {
              upperGuardrail: 0.8,
              lowerGuardrail: 1.2,
              increasePercent: 0.1,
              decreasePercent,
              skipInflationAfterLoss: false,
            },
          },
        },
      });
      const result = calculateProjection(input);
      const decYears = result.projectionByYear.filter(
        (y): y is EngineDecumulationYear => y.phase === "decumulation",
      );
      if (decYears.length === 0) return;
      const initialSpending = decYears[0]!.projectedExpenses;
      // Track number of decrease events
      let decreaseCount = 0;
      for (const year of decYears) {
        if (year.strategyAction === "decrease") decreaseCount++;
        // Floor: after N decreases, spending ≥ initial × (1 - decreasePercent)^N
        const floor =
          initialSpending * Math.pow(1 - decreasePercent, decreaseCount);
        // Allow 1% tolerance on the floor calculation
        expect(year.projectedExpenses).toBeGreaterThanOrEqual(floor * 0.99 - 1);
      }
    });
  });

  // -------------------------------------------------------------------------
  // Group I: Input mutation invariant
  // -------------------------------------------------------------------------

  describe("I: immutability invariants", () => {
    it("20 — engine does not mutate the input ProjectionInput object", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          // Deep-clone the input before running the engine
          const snapshot = JSON.parse(
            JSON.stringify(input, (_k, v) =>
              v instanceof Date ? v.toISOString() : v,
            ),
          );
          calculateProjection(input);
          // Verify primitive fields haven't changed
          expect(input.currentAge).toBe(snapshot.currentAge);
          expect(input.retirementYear).toBe(snapshot.retirementYear);
          expect(input.projectionEndYear).toBe(snapshot.projectionEndYear);
          expect(input.currentSalary).toBe(snapshot.currentSalary);
          expect(input.annualExpenses).toBe(snapshot.annualExpenses);
          // The opening parts (the starting money) are left as given.
          expect(JSON.stringify(input.individualAccounts)).toBe(
            JSON.stringify(snapshot.individualAccounts),
          );
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group J: Override / config invariants
  // -------------------------------------------------------------------------

  describe("J: override and config invariants", () => {
    it("19 — an override sticks forward, and reset: true returns to the defaults", () => {
      const baseYear = AS_OF.getFullYear();
      const input = makeInput({
        accumulationOverrides: [
          { year: baseYear + 1, contributionRate: 0.3 },
          { year: baseYear + 2, reset: true },
          { year: baseYear + 5, contributionRate: 0.2 },
        ],
      });
      const rateIn = new Map(
        calculateProjection(input)
          .projectionByYear.filter(
            (y): y is EngineAccumulationYear => y.phase === "accumulation",
          )
          .map((y) => [y.year, y.config.contributionRate]),
      );
      const defaults = input.accumulationDefaults.contributionRate;
      expect(defaults).not.toBe(0.3);
      expect(
        [0, 1, 2, 3, 4, 5, 6].map((i) => rateIn.get(baseYear + i)),
      ).toEqual([defaults, 0.3, defaults, defaults, defaults, 0.2, 0.2]);
    });

    it("24 — HSA employee + employer match ≤ the shipped limit, and each year's own", () => {
      // IRS counts employer HSA match toward the household limit.
      fc.assert(
        fc.property(
          fc.record({
            hsaBase: fc.integer({ min: 3000, max: 5000 }),
            empMatchRate: fc.double({ min: 0.001, max: 0.01, noNaN: true }),
            salary: fc.integer({ min: 50000, max: 200000 }),
          }),
          (r) => {
            const input = makeInput(
              withCapsAge({
                irsLimitCaps: capsFromBaseLimits({
                  baseLimits: {
                    "401k": 23500,
                    "403b": 23500,
                    hsa: r.hsaBase,
                    ira: 7000,
                    brokerage: 0,
                  },
                }),
                employerMatchRateByCategory: {
                  "401k": 0,
                  "403b": 0,
                  hsa: r.empMatchRate,
                  ira: 0,
                  brokerage: 0,
                },
                currentSalary: r.salary,
              }),
            );
            const years = calculateProjection(input).projectionByYear.filter(
              (y): y is EngineAccumulationYear => y.phase === "accumulation",
            );
            const hsaSlot = (y: EngineAccumulationYear) => {
              const slot = y.slots.find((s) => s.category === "hsa");
              expect(slot, `${y.year}: an HSA slot`).toBeDefined();
              return {
                total: slot!.employeeContrib + slot!.employerMatch,
                limit: slot!.effectiveLimit,
              };
            };
            expect(years.length).toBeGreaterThan(0);
            // This year against the limit the input ships, not the engine's own.
            expect(hsaSlot(years[0]!).total).toBeLessThanOrEqual(
              r.hsaBase + EPSILON,
            );
            for (const year of years) {
              const { total, limit } = hsaSlot(year);
              expect(total).toBeLessThanOrEqual(limit + EPSILON);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group K: money conservation (ENG-07, ENG-18, ENG-32, ENG-33)
  // -------------------------------------------------------------------------

  describe("K: money conservation", () => {
    it("32 — every account, every year: end = start + its flows ± money moved, within a cent", () => {
      for (const arb of [
        arbitraryInput(),
        arbitraryRetiredInput().map((input) => ({
          ...input,
          // RMDs from the first year: the excess past the need is reinvested.
          birthYear: AS_OF.getFullYear() - input.currentAge,
        })),
        arbitraryRmdInput(),
      ]) {
        fc.assert(
          fc.property(arb, (input) => {
            const projected = withAccountsAndSpecs(input);
            expect(
              calculateProjection(projected).projectionByYear[0]!
                .individualAccountBalances.length,
            ).toBe(6);
            expect(conservationMisses(projected)).toEqual([]);
          }),
          { numRuns: NUM_RUNS },
        );
      }
    });

    // A contribution rate near 0 leaves parts holding cents when retirement
    // starts; their rows report those cents.
    it("32 — a part holding under $1 reports its balance to the cent", () => {
      const input = withAccountsAndSpecs(
        makeInput({
          currentAge: 25,
          retirementYear: 2030,
          projectionEndYear: 2045,
          currentSalary: 30000,
          salaryGrowthRate: 0,
          annualExpenses: 20000,
          decumulationAnnualExpenses: 20000,
          returnRates: [{ label: "Age 25", rate: 0.03 }],
          accumulationDefaults: makeAccumulationDefaults({
            contributionRate: 0.000001111111111111062,
            accountSplits: {
              "401k": 0.5,
              "403b": 0,
              hsa: 0.1,
              ira: 0.1,
              brokerage: 0.3,
            },
          }),
          startingBalances: {
            preTax: 0,
            taxFree: 0,
            afterTax: 0,
            afterTaxBasis: 0,
            hsa: 0,
          },
          startingAccountBalances: {
            "401k": { structure: "roth_traditional", traditional: 0, roth: 0 },
            "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
            hsa: { structure: "single_bucket", balance: 0 },
            ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
            brokerage: { structure: "basis_tracking", balance: 0, basis: 0 },
          },
          socialSecurityAnnual: 0,
          ssStartAge: 62,
          inflationRate: 0.01,
        }),
      );
      expect(conservationMisses(input)).toEqual([]);
    });

    it("32 — the reinvested RMD excess is a move the check accounts for", () => {
      const input = withAccountsAndSpecs({
        ...makeInput({
          currentAge: 75,
          retirementYear: AS_OF.getFullYear() - 1,
          projectionEndYear: AS_OF.getFullYear() + 10,
          currentSalary: 0,
          annualExpenses: 20000,
          decumulationAnnualExpenses: 20000,
          birthYear: AS_OF.getFullYear() - 75,
        }),
      });
      const reinvested = calculateProjection(input)
        .projectionByYear.filter((y) => y.phase === "decumulation")
        .reduce((s, y) => s + y.rmdExcessAmount, 0);
      expect(reinvested).toBeGreaterThan(0);
      expect(conservationMisses(input)).toEqual([]);
    });

    // A Roth conversion moves its amount from each Traditional part to the
    // same account's Roth part, so every year's rows conserve the money.
    it("33 — a Roth conversion moves its amount from Traditional to Roth accounts", () => {
      const input = withRothConversions(
        withAccountsAndSpecs(
          makeInput({
            currentAge: 67,
            retirementYear: AS_OF.getFullYear() - 1,
            projectionEndYear: AS_OF.getFullYear() + 15,
            currentSalary: 0,
            annualExpenses: 50000,
            decumulationAnnualExpenses: 50000,
            birthYear: AS_OF.getFullYear() - 67,
          }),
        ),
      );
      const converted = calculateProjection(input)
        .projectionByYear.filter((y) => y.phase === "decumulation")
        .reduce((s, y) => s + y.rothConversionAmount, 0);
      expect(converted).toBeGreaterThan(0);
      expect(conservationMisses(input)).toEqual([]);
    });
  });

  // ---------------------------------------------------------------------------
  // 30. Category boundary: retirement vs portfolio
  // ---------------------------------------------------------------------------

  describe("category boundary", () => {
    it("Portfolio-category contributions are report-only during decumulation", () => {
      fc.assert(
        fc.property(arbitraryInput(), (rawInput) => {
          const input = makeInput(rawInput);
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            const decYr = year as EngineDecumulationYear;
            // brokerageContribution reports Portfolio-category post-retirement
            // contributions for the brokerage page.  It must NOT be applied to
            // retirement balances.  Verify it's non-negative (valid report
            // value) and that allAccountsBalance = sum of tax buckets (no hidden
            // contribution injection).
            expect(decYr.brokerageContribution).toBeGreaterThanOrEqual(0);
            const bucketSum =
              decYr.balanceByTaxType.preTax +
              decYr.balanceByTaxType.taxFree +
              decYr.balanceByTaxType.hsa +
              decYr.balanceByTaxType.afterTax;
            expect(decYr.allAccountsBalance).toBeCloseTo(bucketSum, 0);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
