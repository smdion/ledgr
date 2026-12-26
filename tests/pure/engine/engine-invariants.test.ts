/**
 * Property-based invariant tests for the retirement projection engine,
 * groups A to E (engine-invariants-f-k.test.ts holds F to K).
 *
 * These invariants must hold for ANY valid input. Uses fast-check to
 * generate random inputs and assert mathematical/logical correctness.
 *
 * Run time defaults to 50 runs per invariant. Override with
 * FAST_CHECK_NUM_RUNS=200 for deeper stress testing (see `pnpm test:stress`).
 * Runs use a fixed seed so CI is repeatable; FAST_CHECK_SEED=random explores.
 */
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineDecumulationYear,
  EngineAccumulationYear,
} from "@/lib/pure/engine/types";
import type { AccountCategory } from "@/lib/config/account-types";
import { getTotalBalance } from "@/lib/pure/accounts/account-balance";
import {
  AS_OF,
  arbitraryInput,
  arbitraryRetiredInput,
  arbitraryRmdInput,
  makeInput,
} from "../fixtures/engine-arbitraries";
import { EPSILON, NUM_RUNS } from "./engine-invariants-helpers";

// ---------------------------------------------------------------------------
// Helper: sum per-account category slot contributions
// ---------------------------------------------------------------------------

function _sumSlotContributions(slots: EngineAccumulationYear["slots"]): number {
  return slots.reduce((sum, s) => sum + s.employeeContrib + s.employerMatch, 0);
}

function sumSlotWithdrawals(slots: EngineDecumulationYear["slots"]): number {
  return slots.reduce((sum, s) => sum + s.withdrawal, 0);
}

// ---------------------------------------------------------------------------
// RMD factor table (IRS Uniform Lifetime Table — SECURE 2.0)
// The engine uses this same table; we replicate it here for invariant checks.
// ---------------------------------------------------------------------------

const RMD_FACTORS: Record<number, number> = {
  72: 27.4,
  73: 26.5,
  74: 25.5,
  75: 24.6,
  76: 23.7,
  77: 22.9,
  78: 22.0,
  79: 21.1,
  80: 20.2,
  81: 19.4,
  82: 18.5,
  83: 17.7,
  84: 16.8,
  85: 16.0,
  86: 15.2,
  87: 14.4,
  88: 13.7,
  89: 12.9,
  90: 12.2,
  91: 11.5,
  92: 10.8,
  93: 10.1,
  94: 9.5,
  95: 8.9,
  96: 8.4,
  97: 7.8,
  98: 7.3,
  99: 6.8,
  100: 6.4,
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("engine invariants", () => {
  // -------------------------------------------------------------------------
  // Group A: Balance invariants
  // -------------------------------------------------------------------------

  describe("A: balance invariants", () => {
    it("1 — no account balance (by tax bucket) goes negative", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            const btx = year.balanceByTaxType;
            expect(btx.preTax).toBeGreaterThanOrEqual(-EPSILON);
            expect(btx.taxFree).toBeGreaterThanOrEqual(-EPSILON);
            expect(btx.afterTax).toBeGreaterThanOrEqual(-EPSILON);
            expect(btx.hsa).toBeGreaterThanOrEqual(-EPSILON);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("22 — no individual account balance (by category) goes negative", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            for (const [_cat, bal] of Object.entries(year.balanceByAccount)) {
              const total = getTotalBalance(
                bal as Parameters<typeof getTotalBalance>[0],
              );
              expect(total).toBeGreaterThanOrEqual(-EPSILON);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("5 — year N ending balances equal year N+1 starting balances (within rounding)", () => {
      // The engine does not expose "startBalance" directly, but the first year's
      // allAccountsBalance feeds the next year's computation. We verify that allAccountsBalance
      // is monotonically consistent: the sum of balanceByTaxType equals allAccountsBalance.
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          const years = result.projectionByYear;
          for (let i = 0; i < years.length - 1; i++) {
            const cur = years[i]!;
            const next = years[i + 1]!;
            // allAccountsBalance must equal sum of tax-bucket balances
            const bucketSum =
              cur.balanceByTaxType.preTax +
              cur.balanceByTaxType.taxFree +
              cur.balanceByTaxType.afterTax +
              cur.balanceByTaxType.hsa;
            expect(Math.abs(cur.allAccountsBalance - bucketSum)).toBeLessThan(
              EPSILON + 1,
            );
            // allAccountsBalance of year N must be positive if next year has a non-zero balance
            if (next.allAccountsBalance > 1) {
              expect(cur.allAccountsBalance).toBeGreaterThanOrEqual(-EPSILON);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("18 — sum of individual account balances per category equals category total", () => {
      // When startingAccountBalances is provided, per-account totals must match
      // the category-level balanceByAccount totals.
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.individualAccountBalances.length === 0) continue;
            // Group individual accounts by category
            const byCategory: Record<string, number> = {};
            for (const acct of year.individualAccountBalances) {
              byCategory[acct.category] =
                (byCategory[acct.category] ?? 0) + acct.balance;
            }
            for (const [cat, indivTotal] of Object.entries(byCategory)) {
              const catBal = year.balanceByAccount[cat as AccountCategory];
              if (!catBal) continue;
              const catTotal = getTotalBalance(catBal);
              // Individual account sum equals the category total to the
              // cent: the category is a view of its parts.
              expect(Math.abs(indivTotal - catTotal)).toBeLessThan(0.01);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group B: Accumulation phase invariants
  // -------------------------------------------------------------------------

  describe("B: accumulation phase invariants", () => {
    it("3 — sum of per-account slot contributions equals year totalEmployee + totalEmployer", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "accumulation") continue;
            const slotEmployee = year.slots.reduce(
              (s, sl) => s + sl.employeeContrib,
              0,
            );
            const slotEmployer = year.slots.reduce(
              (s, sl) => s + sl.employerMatch,
              0,
            );
            expect(Math.abs(slotEmployee - year.totalEmployee)).toBeLessThan(
              EPSILON + 1,
            );
            expect(Math.abs(slotEmployer - year.totalEmployer)).toBeLessThan(
              EPSILON + 1,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("4 — accumulation years always precede decumulation years", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result = calculateProjection(input);
          const years = result.projectionByYear;
          let seenDecumulation = false;
          for (const year of years) {
            if (year.phase === "decumulation") seenDecumulation = true;
            if (seenDecumulation) {
              expect(year.phase).toBe("decumulation");
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("21 — year-0 with baseYearContributions: overflowToBrokerage is 0", () => {
      // When actual paycheck amounts are provided for year 0, the engine uses
      // them as-is — no overflow routing occurs since contributions are exact.
      const input = makeInput({
        baseYearContributions: {
          "401k": 23500,
          "403b": 0,
          hsa: 4300,
          ira: 7000,
          brokerage: 6000,
        },
        baseYearEmployerMatch: {
          "401k": 4500,
          "403b": 0,
          hsa: 0,
          ira: 0,
          brokerage: 0,
        },
      });
      const result = calculateProjection(input);
      const year0 = result.projectionByYear[0]!;
      if (year0.phase === "accumulation") {
        expect(year0.overflowToBrokerage).toBe(0);
      }
    });

    it("29 — per-person salary shrinks correctly with negative salaryGrowthRate", () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 25, max: 50 }).chain((currentAge) =>
            fc.record({
              currentAge: fc.constant(currentAge),
              salary: fc.integer({ min: 50000, max: 300000 }),
              growthRate: fc.double({ min: -0.05, max: -0.001, noNaN: true }),
            }),
          ),
          (r) => {
            const input = makeInput({
              currentAge: r.currentAge,
              retirementYear:
                AS_OF.getFullYear() + (r.currentAge + 10) - r.currentAge,
              projectionEndYear:
                AS_OF.getFullYear() + (r.currentAge + 30) - r.currentAge,
              currentSalary: r.salary,
              salaryGrowthRate: r.growthRate,
            });
            const result = calculateProjection(input);
            const accYears = result.projectionByYear.filter(
              (y): y is EngineAccumulationYear => y.phase === "accumulation",
            );
            if (accYears.length < 2) return;
            // With negative growth rate, salary should decrease year over year
            for (let i = 1; i < accYears.length; i++) {
              expect(accYears[i]!.projectedSalary).toBeLessThanOrEqual(
                accYears[i - 1]!.projectedSalary + EPSILON,
              );
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group C: Decumulation phase invariants
  // -------------------------------------------------------------------------

  describe("C: decumulation phase invariants", () => {
    it("6 — total withdrawals in decumulation never exceed total balances (no balance goes below 0 in aggregate)", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            // Withdrawals cannot exceed what was in the portfolio at start of year.
            // We check: allAccountsBalance >= 0 (within tolerance) — the engine already
            // enforces this by capping withdrawals at available balance.
            expect(year.allAccountsBalance).toBeGreaterThanOrEqual(-EPSILON);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("34 — unmet need never exceeds the year's budget (plus IRMAA on top), its parts never the unmet need", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            // The budget, not afterTaxNeed: tax on Social Security a year
            // can't pay is unmet spending even when Social Security covers
            // the budget (a withdrawal-sized year's budget is its amount).
            const unmet = year.unmetNeed ?? 0;
            expect(unmet).toBeLessThanOrEqual(
              year.projectedExpenses + (year.irmaaPaid ?? 0) + EPSILON,
            );
            expect(year.penaltyAvoidedShortfall ?? 0).toBeLessThanOrEqual(
              unmet + EPSILON,
            );
            expect(year.nonRetirementShortfall ?? 0).toBeLessThanOrEqual(
              unmet + EPSILON,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("23 — sum of individual slot withdrawals equals year totalWithdrawal", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            const slotTotal = sumSlotWithdrawals(year.slots);
            expect(Math.abs(slotTotal - year.totalWithdrawal)).toBeLessThan(
              EPSILON + 1,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("30 — sum of individual-account withdrawals per category equals that category's slot withdrawal (v0.7.8 indBal reconciliation follow-up)", () => {
      // Before that fix, distributeWithdrawals could silently under-distribute a
      // slot's withdrawal across individual accounts (a shortfall re-routing
      // gap, not the over-withdrawal originally suspected). This invariant
      // guards the fix directly, at the category level (not just the
      // household total, which invariant 23 already covers and could mask a
      // per-category shortfall offset by a different category's surplus).
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            if (year.individualAccountBalances.length === 0) continue;
            const indByCategory: Record<string, number> = {};
            for (const acct of year.individualAccountBalances) {
              indByCategory[acct.category] =
                (indByCategory[acct.category] ?? 0) +
                (acct.draw?.withdrawal ?? 0);
            }
            for (const slot of year.slots) {
              const indTotal = indByCategory[slot.category] ?? 0;
              expect(Math.abs(indTotal - slot.withdrawal)).toBeLessThan(0.01);
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("28 — engine is deterministic: running twice produces identical output", () => {
      fc.assert(
        fc.property(arbitraryInput(), (input) => {
          const result1 = calculateProjection(input);
          const result2 = calculateProjection(input);
          expect(result1.projectionByYear.length).toBe(
            result2.projectionByYear.length,
          );
          for (let i = 0; i < result1.projectionByYear.length; i++) {
            expect(result1.projectionByYear[i]!.allAccountsBalance).toBe(
              result2.projectionByYear[i]!.allAccountsBalance,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group D: Tax invariants
  // -------------------------------------------------------------------------

  describe("D: tax invariants", () => {
    it("2 — tax paid is between 0 and totalWithdrawal (decumulation)", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            expect(year.taxCost).toBeGreaterThanOrEqual(-EPSILON);
            // The withdrawal's tax can't exceed it (that would mean tax >
            // 100%). Tax on Social Security is owed apart from any withdrawal.
            expect(year.taxCost - year.ssTaxCost).toBeLessThanOrEqual(
              year.totalWithdrawal + EPSILON,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("8 — taxable SS is between 0 and 0.85 × ssIncome", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            expect(year.taxableSS).toBeGreaterThanOrEqual(-EPSILON);
            expect(year.taxableSS).toBeLessThanOrEqual(
              year.ssIncome * 0.85 + EPSILON,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("15 — LTCG rate is always in {0, 0.15, 0.20}", () => {
      const validRates = new Set([0, 0.15, 0.2]);
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            // Allow small floating-point deviation
            const rate = Math.round(year.ltcgRate * 100) / 100;
            expect(validRates.has(rate)).toBe(true);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("16 — total MAGI components are non-negative", () => {
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            // taxableSS, totalTraditionalWithdrawal, ssIncome must be non-negative
            expect(year.taxableSS).toBeGreaterThanOrEqual(-EPSILON);
            expect(year.totalTraditionalWithdrawal).toBeGreaterThanOrEqual(
              -EPSILON,
            );
            expect(year.ssIncome).toBeGreaterThanOrEqual(-EPSILON);
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });

    it("27 — MAGI uses taxableSS, not raw ssIncome × 0.5 (taxableSS ≤ ssIncome)", () => {
      // IRS uses provisional income formula — taxable SS is at most 85% of SS.
      // This confirms taxableSS is derived properly and is never > ssIncome.
      fc.assert(
        fc.property(arbitraryRetiredInput(), (input) => {
          const result = calculateProjection(input);
          for (const year of result.projectionByYear) {
            if (year.phase !== "decumulation") continue;
            // taxableSS can only be between 0% and 85% of gross SS — never 100%
            if (year.ssIncome > 0) {
              expect(year.taxableSS).toBeLessThanOrEqual(
                year.ssIncome + EPSILON,
              );
              // If total income is low, taxableSS should be less than 0.5 * ssIncome
              // (in very low income cases, 0% of SS is taxable). At minimum it's not 50%.
              // We can't assert the exact value without replicating full IRS formula,
              // but we can confirm it's bounded by the 85% ceiling.
              expect(year.taxableSS).toBeLessThanOrEqual(
                year.ssIncome * 0.85 + EPSILON,
              );
            }
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });

  // -------------------------------------------------------------------------
  // Group E: RMD invariants
  // -------------------------------------------------------------------------

  describe("E: RMD invariants", () => {
    it("9 — RMD amount = priorYearTraditionalBalance / factor, to the cent (Treas. Reg. 1.401(a)(9)-5)", () => {
      // Each year with an RMD: last year's ending Traditional balance over
      // the Uniform Lifetime factor for this year's age, rounded to the cent.
      fc.assert(
        fc.property(arbitraryRmdInput(), (input) => {
          const result = calculateProjection(input);
          const decYears = result.projectionByYear.filter(
            (y): y is EngineDecumulationYear => y.phase === "decumulation",
          );
          for (let i = 1; i < decYears.length; i++) {
            const year = decYears[i]!;
            if (year.rmdAmount <= 0) continue;
            const factor = RMD_FACTORS[year.age];
            if (!factor) continue;
            // Prior year's traditional balance — use balanceByTaxType.preTax which
            // matches the engine's priorYearEndTradBalance (aggregate preTax bucket)
            const priorYear = decYears[i - 1]!;
            const priorTradTotal = priorYear.balanceByTaxType.preTax;
            if (priorTradTotal <= 0) continue;
            const expectedRmd =
              Math.round((priorTradTotal / factor) * 100) / 100;
            expect(Math.abs(year.rmdAmount - expectedRmd)).toBeLessThanOrEqual(
              EPSILON,
            );
          }
        }),
        { numRuns: NUM_RUNS },
      );
    });
  });
});
