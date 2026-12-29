/**
 * Property tests over households drawn from config (every status a
 * projection files as, one or two people), over two owners' parts with
 * Portfolio parts beside them (money stays in its parent and its owner's
 * part), and metamorphic properties: a change to one input moves the result
 * one way only.
 *
 * Runs and seed as engine-invariants.test.ts: FAST_CHECK_NUM_RUNS (default
 * 50; `pnpm test:stress` 200, the nightly job 1,000) and FAST_CHECK_SEED
 * (default 1; "random" explores).
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineYearProjection,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import { isPortfolioParent } from "@/lib/config/account-types";
import {
  arbitraryHousehold,
  arbitraryInput,
  arbitraryPartsHousehold,
  withPortfolioParts,
} from "../fixtures/engine-arbitraries";

const NUM_RUNS = parseInt(process.env.FAST_CHECK_NUM_RUNS ?? "50", 10);
const SEED_SETTING = process.env.FAST_CHECK_SEED ?? "1";
if (SEED_SETTING !== "random")
  fc.configureGlobal({ seed: Number(SEED_SETTING) });
const EPSILON = 0.011; // a cent, plus float dust

/** The balance of all accounts at the end of the projection's last year. */
function endBalance(input: ProjectionInput): number {
  const last = calculateProjection(input).projectionByYear.at(-1);
  if (!last) throw new Error("the projection has no years");
  return last.allAccountsBalance;
}

describe("households from config: any filing status, one or two people", () => {
  it("no tax bucket goes negative", () => {
    fc.assert(
      fc.property(arbitraryHousehold(), (input) => {
        for (const year of calculateProjection(input).projectionByYear) {
          for (const balance of Object.values(year.balanceByTaxType))
            expect(balance).toBeGreaterThanOrEqual(-EPSILON);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("taxable Social Security is between 0 and 85% of it (IRC 86(a)(2))", () => {
    fc.assert(
      fc.property(arbitraryHousehold(), (input) => {
        for (const year of calculateProjection(input).projectionByYear) {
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

  it("a withdrawal's tax is between 0 and the withdrawal", () => {
    fc.assert(
      fc.property(arbitraryHousehold(), (input) => {
        for (const year of calculateProjection(input).projectionByYear) {
          if (year.phase !== "decumulation") continue;
          expect(year.taxCost).toBeGreaterThanOrEqual(-EPSILON);
          // Tax on Social Security is owed apart from any withdrawal.
          expect(year.taxCost - year.ssTaxCost).toBeLessThanOrEqual(
            year.totalWithdrawal + EPSILON,
          );
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

/** A year's parts of one parent group, by part key. */
function partsOf(year: EngineYearProjection, portfolio: boolean) {
  return new Map(
    year.individualAccountBalances
      .filter((a) => isPortfolioParent(a.parentCategory) === portfolio)
      .map((a) => [a.accountKey, a]),
  );
}

/** Each owner's RMD in a year's row. */
function rmdsOf(year: EngineYearProjection) {
  return (
    (year.phase === "accumulation" ? year.rmd?.byPerson : year.rmdByPerson) ??
    []
  );
}

const DOLLAR = 1;
const portfolioMoney = fc.record({
  brokerage: fc.integer({ min: 1_000, max: 500_000 }),
  roth: fc.integer({ min: 1_000, max: 200_000 }),
  saving: fc.oneof(fc.constant(0), fc.integer({ min: 1_000, max: 20_000 })),
});

describe("two owners' accounts held in parts, Retirement and Portfolio", () => {
  it("Portfolio money moves no Retirement figure", () => {
    fc.assert(
      fc.property(arbitraryPartsHousehold(), portfolioMoney, (input, money) => {
        const alone = calculateProjection(input).projectionByYear;
        const withPortfolio = calculateProjection(
          withPortfolioParts(input, money),
        ).projectionByYear;
        expect(withPortfolio).toHaveLength(alone.length);
        alone.forEach((year, i) => {
          const other = withPortfolio[i]!;
          expect(
            Math.abs(other.retirementBalance - year.retirementBalance),
            `${year.year} retirement balance`,
          ).toBeLessThanOrEqual(DOLLAR);
          const retirement = partsOf(year, false);
          // The six accounts in two owners' parts.
          expect(retirement.size).toBeGreaterThanOrEqual(12);
          const otherRetirement = partsOf(other, false);
          for (const [key, part] of retirement)
            expect(
              Math.abs(
                (otherRetirement.get(key)?.balance ?? NaN) - part.balance,
              ),
              `${year.year} ${key}`,
            ).toBeLessThanOrEqual(DOLLAR);
        });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("Portfolio parts with no spec get no contributions and no draws", () => {
    fc.assert(
      fc.property(arbitraryPartsHousehold(), portfolioMoney, (input, money) => {
        const years = calculateProjection(
          withPortfolioParts(input, { ...money, saving: 0 }),
        ).projectionByYear;
        for (const year of years) {
          const portfolio = partsOf(year, true);
          expect(portfolio.size, `${year.year} Portfolio parts`).toBe(2);
          for (const [key, part] of portfolio) {
            const label = `${year.year} ${key}`;
            expect(part.contribution, label).toBe(0);
            expect(part.employerMatch, label).toBe(0);
            expect(part.overflowContribution ?? 0, label).toBe(0);
            expect(part.rampContribution ?? 0, label).toBe(0);
            expect(part.draw?.withdrawal ?? 0, label).toBe(0);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // The household files one return, so two owners' RMDs share one tax bill, and what is left is
  // split by what each drew: from the first year both have taken one, owner 2's money rightly
  // moves the tax rate owner 1 pays. Up to then nothing is shared, to the cent.
  it("before retirement, owner 2's starting parts never move owner 1's until both have taken an RMD", () => {
    fc.assert(
      fc.property(
        arbitraryPartsHousehold(),
        fc.double({ min: 0, max: 3, noNaN: true }),
        (household, scale) => {
          // A draw is split by balance across owners: with no budget before retirement, none is taken.
          const input: ProjectionInput = { ...household, annualExpenses: 0 };
          const scaled: ProjectionInput = {
            ...input,
            individualAccounts: input.individualAccounts.map((ia) =>
              ia.ownerPersonId === 2
                ? {
                    ...ia,
                    startingBalance: Math.round(ia.startingBalance * scale),
                    ...(ia.startingBasis == null
                      ? {}
                      : {
                          startingBasis: Math.round(ia.startingBasis * scale),
                        }),
                  }
                : ia,
            ),
          };
          const ownerOnes = (year: EngineYearProjection) =>
            year.individualAccountBalances.filter((a) => a.ownerPersonId === 1);
          const before = (years: EngineYearProjection[]) =>
            years.filter((y) => y.year < input.retirementYear);
          const base = before(calculateProjection(input).projectionByYear);
          const moved = before(calculateProjection(scaled).projectionByYear);
          const tookRmd = new Set<number>();
          let compared = 0;
          for (const [i, year] of base.entries()) {
            for (const rmd of [...rmdsOf(year), ...rmdsOf(moved[i]!)])
              tookRmd.add(rmd.personId);
            if (tookRmd.size === 2) break;
            compared++;
            const other = new Map(
              ownerOnes(moved[i]!).map((a) => [a.accountKey, a.balance]),
            );
            const parts = ownerOnes(year);
            expect(parts.length, `${year.year} owner 1's parts`).toBe(6);
            for (const part of parts)
              expect(
                Math.abs((other.get(part.accountKey) ?? NaN) - part.balance),
                `${year.year} ${part.accountKey}`,
              ).toBe(0);
          }
          expect(compared, "years compared").toBeGreaterThan(0);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("metamorphic properties", () => {
  it("a larger Retirement budget never leaves more at the end", () => {
    fc.assert(
      fc.property(
        arbitraryInput(),
        fc.integer({ min: 1_000, max: 40_000 }),
        (input, more) => {
          const larger = {
            ...input,
            decumulationAnnualExpenses: input.decumulationAnnualExpenses + more,
          };
          expect(endBalance(larger)).toBeLessThanOrEqual(
            endBalance(input) + EPSILON,
          );
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("a higher return never leaves less at the end", () => {
    fc.assert(
      fc.property(
        arbitraryInput(),
        fc.double({ min: 0.001, max: 0.03, noNaN: true }),
        (input, more) => {
          const higher = {
            ...input,
            returnRates: input.returnRates.map((r) => ({
              ...r,
              rate: r.rate + more,
            })),
          };
          expect(endBalance(higher)).toBeGreaterThanOrEqual(
            endBalance(input) - EPSILON,
          );
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
