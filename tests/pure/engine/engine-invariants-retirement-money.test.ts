/**
 * Engine invariants: retirement money stays retirement money through
 * overflow, lump sums, goals, the contribution-rate ceiling and Simple tax mode.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import {
  toSimpleTaxMode,
  type SimpleTaxModeParts,
} from "@/lib/pure/tax/simple-tax-mode";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type {
  ProjectionInput,
  EngineDecumulationYear,
  EngineAccumulationYear,
  EngineYearProjection,
} from "@/lib/pure/engine/types";
import { engineInput } from "../fixtures/engine-input";
import { openingTotals } from "@/lib/pure/accounts/opening-totals";
import { overflowFixture, overflowInput } from "./engine-invariants-helpers";

/** A working year (throws if the projection put it in retirement). */
function asAccumulation(y: EngineYearProjection): EngineAccumulationYear {
  if (y.phase !== "accumulation")
    throw new Error(`${y.year} is not a working year`);
  return y;
}

describe("engine invariants", () => {
  describe("retirement money stays retirement money", () => {
    it("overflow is added once, to Retirement accounts, and per-account balances add up", () => {
      const years = calculateProjection(overflowInput()).projectionByYear.slice(
        0,
        5,
      );
      let portfolioPrev = 10000;
      for (const y of years) {
        const accts = y.individualAccountBalances ?? [];
        const brokerage = accts.filter((a) => a.category === "brokerage");
        expect(
          asAccumulation(y).overflowToBrokerage,
          `${y.year} overflow`,
        ).toBeGreaterThan(0);
        expect(
          brokerage.reduce((s, a) => s + a.balance, 0),
          `${y.year} brokerage accounts = brokerage total`,
        ).toBeCloseTo(y.balanceByTaxType.afterTax, 0);
        // The Portfolio brokerage grows only by its own contribution.
        const portfolio = brokerage.find(
          (a) => a.parentCategory === "Portfolio",
        )!;
        expect(portfolio.balance - portfolioPrev).toBeLessThanOrEqual(5000.01);
        portfolioPrev = portfolio.balance;
      }
    });

    it("a lump sum with no named account goes to a Retirement account", () => {
      const base = overflowInput();
      const year = base.asOfDate.getFullYear() + 1;
      const input: ProjectionInput = {
        ...base,
        // Portfolio brokerage listed first: the old first-match picked it.
        individualAccounts: [...base.individualAccounts].reverse(),
        accumulationOverrides: [
          ...base.accumulationOverrides,
          { year, lumpSums: [{ amount: 50000, targetAccount: "brokerage" }] },
        ] satisfies ProjectionInput["accumulationOverrides"],
      };
      const without = calculateProjection(base).projectionByYear.find(
        (y) => y.year === year,
      )!;
      const withLump = calculateProjection(input).projectionByYear.find(
        (y) => y.year === year,
      )!;
      const bal = (y: typeof without, parent: string) =>
        (y.individualAccountBalances ?? [])
          .filter(
            (a) => a.category === "brokerage" && a.parentCategory === parent,
          )
          .reduce((t, a) => t + a.balance, 0);
      expect(bal(withLump, "Portfolio")).toBeCloseTo(
        bal(without, "Portfolio"),
        0,
      );
      expect(
        bal(withLump, "Retirement") - bal(without, "Retirement"),
      ).toBeCloseTo(50000, 0);
    });

    it("a brokerage goal draws only Portfolio money, capped at what it holds", () => {
      const base = overflowInput();
      const year = base.asOfDate.getFullYear() + 2;
      const withGoal = (targetAmount: number): ProjectionInput => ({
        ...base,
        brokerageGoals: [
          { id: 1, name: "Car", targetAmount, targetYear: year, priority: 1 },
        ],
      });
      const at = (input: ProjectionInput) =>
        calculateProjection(input).projectionByYear.find(
          (y) => y.year === year,
        )!;
      const parentBal = (y: ReturnType<typeof at>, parent: string) =>
        (y.individualAccountBalances ?? [])
          .filter((a) => a.parentCategory === parent)
          .reduce((t, a) => t + a.balance, 0);
      const without = at(base);
      // A goal smaller than the Portfolio brokerage: Retirement untouched.
      const small = at(withGoal(10000));
      expect(parentBal(small, "Retirement")).toBeCloseTo(
        parentBal(without, "Retirement"),
        0,
      );
      expect(
        parentBal(without, "Portfolio") - parentBal(small, "Portfolio"),
      ).toBeCloseTo(10000, 0);
      // A goal bigger than the Portfolio brokerage: draws what it holds,
      // never the Retirement brokerage.
      const big = at(withGoal(1_000_000));
      expect(parentBal(big, "Retirement")).toBeCloseTo(
        parentBal(without, "Retirement"),
        0,
      );
      expect(parentBal(big, "Portfolio")).toBeLessThan(1);
    });

    it("the contribution-rate ceiling caps retirement contributions only", () => {
      const base = overflowInput();
      // An override's 10% retirement rate on $200k = $20k a year; the 401(k) spec wants
      // $40k and the Retirement brokerage $5k, the Portfolio brokerage $5k.
      const capped = (portfolioSpec: number): ProjectionInput => ({
        ...base,
        accumulationOverrides: [
          { year: base.asOfDate.getFullYear(), contributionRate: 0.1 },
        ],
        contributionSpecs: base.contributionSpecs!.map((sp) =>
          sp.parentCategory === "Portfolio"
            ? { ...sp, value: portfolioSpec / 12, baseAnnual: portfolioSpec }
            : sp,
        ),
      });
      const contribs = (input: ProjectionInput) => {
        const y = calculateProjection(input).projectionByYear[1]!;
        const by = (parent: string) =>
          (y.individualAccountBalances ?? [])
            .filter((a) => a.parentCategory === parent)
            .reduce((t, a) => t + (a.contribution ?? 0), 0);
        return { retirement: by("Retirement"), portfolio: by("Portfolio") };
      };
      const small = contribs(capped(5000));
      expect(small.portfolio).toBeCloseTo(5000, 0);
      expect(small.retirement).toBeCloseTo(20000, 0);
      // More Portfolio savings never shrinks retirement contributions.
      const big = contribs(capped(50000));
      expect(big.portfolio).toBeCloseTo(50000, 0);
      expect(big.retirement).toBeCloseTo(small.retirement, 0);
    });

    // Shared check: per-account brokerage = brokerage total, every year in
    // the window.
    const brokerageAddsUp = (input: ProjectionInput, years = 4) => {
      for (const y of calculateProjection(input).projectionByYear.slice(
        0,
        years,
      )) {
        const brokerage = (y.individualAccountBalances ?? []).filter(
          (a) => a.category === "brokerage",
        );
        expect(
          brokerage.reduce((t, a) => t + a.balance, 0),
          `${y.year} brokerage accounts = brokerage total`,
        ).toBeCloseTo(y.balanceByTaxType.afterTax, 0);
      }
    };

    it("the first (pro-rated) year: the ceiling keeps the Portfolio part and adds nothing", () => {
      const base = overflowInput();
      const input: ProjectionInput = {
        ...base,
        accumulationOverrides: [
          { year: base.asOfDate.getFullYear(), contributionRate: 0.05 },
        ],
      };
      const y0 = asAccumulation(
        calculateProjection(input).projectionByYear[0]!,
      );
      const proRate = y0.proRateFraction ?? 1;
      const contrib = (parent: string) =>
        (y0.individualAccountBalances ?? [])
          .filter((a) => a.parentCategory === parent)
          .reduce((t, a) => t + (a.contribution ?? 0), 0);
      expect(contrib("Portfolio")).toBeCloseTo(5000 * proRate, 0);
      expect(contrib("Retirement")).toBeCloseTo(200000 * 0.05 * proRate, 0);
      brokerageAddsUp(input);
    });

    it("overflow under a binding ceiling with only a Portfolio brokerage spec is still routed", () => {
      const base = overflowInput();
      brokerageAddsUp({
        ...base,
        accumulationOverrides: [
          ...base.accumulationOverrides,
          { year: base.asOfDate.getFullYear(), contributionRate: 0.15 },
        ],
        contributionSpecs: base.contributionSpecs!.filter(
          (sp) => sp.name !== "Retirement brokerage",
        ),
      });
    });

    it("a Retirement brokerage with no spec of its own takes the overflow, not a Portfolio spec", () => {
      const base = overflowInput();
      const input: ProjectionInput = {
        ...base,
        contributionSpecs: base.contributionSpecs!.filter(
          (sp) => sp.name !== "Retirement brokerage",
        ),
      };
      let portfolioPrev = 10000;
      for (const y of calculateProjection(input).projectionByYear.slice(0, 4)) {
        const portfolio = (y.individualAccountBalances ?? []).find(
          (a) => a.parentCategory === "Portfolio",
        )!;
        expect(
          portfolio.balance - portfolioPrev,
          `${y.year}`,
        ).toBeLessThanOrEqual(5000.01);
        portfolioPrev = portfolio.balance;
      }
      brokerageAddsUp(input);
    });

    describe("no Retirement brokerage: overflow lands in the projection-only one", () => {
      const projected: IndividualAccountInput = {
        name: "Retirement brokerage (projected)",
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 0,
        startingBasis: 0,
        parentCategory: "Retirement",
        origin: "projected",
      };
      const withoutRetirementBrokerage = (
        keepPortfolio: boolean,
      ): ProjectionInput => {
        const base = overflowFixture();
        const afterTax = keepPortfolio ? 10000 : 0;
        return engineInput({
          ...base,
          startingBalances: {
            ...base.startingBalances,
            afterTax,
            afterTaxBasis: afterTax,
          },
          startingAccountBalances: {
            ...base.startingAccountBalances!,
            brokerage: {
              structure: "basis_tracking",
              balance: afterTax,
              basis: afterTax,
            },
          },
          contributionSpecs: base.contributionSpecs!.filter(
            (sp) =>
              sp.name === "401k" ||
              (keepPortfolio && sp.name === "Long-term brokerage"),
          ),
          baseYearContributions: {
            ...base.baseYearContributions!,
            brokerage: keepPortfolio ? 5000 : 0,
          },
          individualAccounts: [
            ...base.individualAccounts!.filter(
              (ia) =>
                ia.name === "401k" ||
                (keepPortfolio && ia.name === "Long-term brokerage"),
            ),
            projected,
          ],
        });
      };

      it("only a Portfolio brokerage: the Portfolio one gets none of it", () => {
        const input = withoutRetirementBrokerage(true);
        let portfolioPrev = 10000;
        const years = calculateProjection(input).projectionByYear.slice(0, 4);
        for (const y of years) {
          const accts = y.individualAccountBalances ?? [];
          const portfolio = accts.find(
            (a) => a.parentCategory === "Portfolio",
          )!;
          expect(
            portfolio.balance - portfolioPrev,
            `${y.year}`,
          ).toBeLessThanOrEqual(5000.01);
          portfolioPrev = portfolio.balance;
        }
        expect(
          years[3]!.individualAccountBalances!.find((a) => a.projectedOnly)
            ?.balance,
        ).toBeGreaterThan(0);
        brokerageAddsUp(input);
      });

      it("a retirement lump sum lands in the projection-only one, not Portfolio", () => {
        const base = withoutRetirementBrokerage(true);
        const year = base.asOfDate.getFullYear() + 1;
        const portfolioIn = (input: ProjectionInput) =>
          calculateProjection(input)
            .projectionByYear.find((y) => y.year === year)!
            .individualAccountBalances!.find(
              (a) => a.parentCategory === "Portfolio",
            )!.balance;
        const input: ProjectionInput = {
          ...base,
          accumulationOverrides: [
            ...base.accumulationOverrides,
            { year, lumpSums: [{ amount: 50000, targetAccount: "brokerage" }] },
          ] satisfies ProjectionInput["accumulationOverrides"],
        };
        expect(portfolioIn(input)).toBeCloseTo(portfolioIn(base), 0);
        brokerageAddsUp(input);
      });

      it("no brokerage at all: the projection-only one holds all of it", () => {
        const input = withoutRetirementBrokerage(false);
        brokerageAddsUp(input);
      });
    });

    it("the ramp stays Portfolio money when only a Retirement brokerage has a spec", () => {
      const base = overflowInput();
      const input = {
        ...base,
        contributionSpecs: base.contributionSpecs!.filter(
          (sp) => sp.name !== "Long-term brokerage",
        ),
      };
      const year = base.asOfDate.getFullYear() + 2;
      const portfolio = (i: ProjectionInput) =>
        calculateProjection(i)
          .projectionByYear.find((y) => y.year === year)!
          .individualAccountBalances!.find(
            (a) => a.parentCategory === "Portfolio",
          )!.balance;
      expect(
        portfolio({ ...input, brokerageContributionRamp: 1000 }) -
          portfolio(input),
      ).toBeCloseTo(2000 + 1000, 0); // two ramp years: +$1k, +$2k
      brokerageAddsUp({ ...input, brokerageContributionRamp: 1000 });
    });

    describe("Simple tax mode: the retirement side, collapsed", () => {
      const zero = { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 };
      // What the payload derives for overflowInput's retirement money.
      const parts: SimpleTaxModeParts = {
        retirementBuckets: {
          preTax: 100000,
          taxFree: 0,
          hsa: 0,
          afterTax: 10000,
          afterTaxBasis: 10000,
        },
        defaults: {
          baseYearContributions: { ...zero, "401k": 40000, brokerage: 5000 },
          baseYearEmployerMatch: zero,
          employerMatchRateByCategory: zero,
          accountSplits: {
            ...zero,
            "401k": 40000 / 45000,
            brokerage: 5000 / 45000,
          },
          taxSplits: {},
        },
      };
      const endBalances = (input: ProjectionInput) =>
        calculateProjection(toSimpleTaxMode(input, parts)).projectionByYear.map(
          (y) => Math.round(y.allAccountsBalance),
        );
      const portfolioSpec = overflowInput().contributionSpecs!.find(
        (sp) => sp.parentCategory === "Portfolio",
      )!;

      it("Portfolio balances, savings, goals, lump sums, ramp and switches change nothing", () => {
        const base = overflowInput();
        const y1 = base.asOfDate.getFullYear() + 1;
        const y30 = base.asOfDate.getFullYear() + 30;
        const switchSpecs = base.contributionSpecs!.filter(
          (sp) => sp.parentCategory !== "Portfolio",
        );
        const withSwitch = (specs: typeof switchSpecs): ProjectionInput => ({
          ...base,
          contributionSpecs: switchSpecs,
          profileSwitches: [
            {
              year: y1 + 2,
              contributionSpecs: specs,
              employerMatchRateByCategory: zero,
              baseYearContributions: zero,
              baseYearEmployerMatch: zero,
              contributionRate: 0.5,
              retirementOnly: {
                baseYearContributions: zero,
                baseYearEmployerMatch: zero,
                employerMatchRateByCategory: zero,
              },
            },
          ],
        });
        const plain = withSwitch(switchSpecs);
        const withPortfolio: ProjectionInput = {
          ...withSwitch([...switchSpecs, portfolioSpec]),
          contributionSpecs: base.contributionSpecs,
          individualAccounts: base.individualAccounts.map((ia) =>
            ia.parentCategory === "Portfolio"
              ? { ...ia, startingBalance: 1010000 }
              : ia,
          ),
          brokerageGoals: [
            {
              id: 1,
              name: "Car",
              targetAmount: 40000,
              targetYear: y1 + 1,
              priority: 1,
            },
          ],
          brokerageContributionRamp: 1000,
          accumulationOverrides: [
            ...base.accumulationOverrides,
            {
              year: y1,
              lumpSums: [
                {
                  amount: 50000,
                  targetAccount: "brokerage",
                  targetParentCategory: "Portfolio",
                },
                // Named, Portfolio money: lands in the Portfolio account.
                {
                  amount: 25000,
                  targetAccount: "brokerage",
                  targetAccountName: "Long-term brokerage",
                  targetParentCategory: "Portfolio",
                },
              ],
            },
          ] satisfies ProjectionInput["accumulationOverrides"],
          decumulationOverrides: [
            {
              year: y30,
              lumpSums: [
                {
                  amount: 70000,
                  targetAccount: "brokerage",
                  targetParentCategory: "Portfolio",
                },
              ],
            },
          ] satisfies ProjectionInput["decumulationOverrides"],
        };
        expect(endBalances(withPortfolio)).toEqual(endBalances(plain));
      });

      it("keeps what is retirement money (retirement lump sums) and leaves out the ramp, which is Portfolio saving", () => {
        const base = overflowInput();
        const y1 = base.asOfDate.getFullYear() + 1;
        const noPortfolio: ProjectionInput = {
          ...base,
          contributionSpecs: base.contributionSpecs!.filter(
            (sp) => sp.parentCategory !== "Portfolio",
          ),
          individualAccounts: base.individualAccounts.filter(
            (ia) => ia.parentCategory !== "Portfolio",
          ),
        };
        // Year 5 (the 0%-growth fixture is spent down by the end).
        const last = (input: ProjectionInput) => endBalances(input)[5]!;
        expect(
          last({ ...noPortfolio, brokerageContributionRamp: 1000 }),
        ).toEqual(last(noPortfolio));
        expect(
          last({
            ...noPortfolio,
            accumulationOverrides: [
              {
                year: y1,
                lumpSums: [{ amount: 50000, targetAccount: "brokerage" }],
              },
            ] satisfies ProjectionInput["accumulationOverrides"],
          }),
        ).toBeGreaterThan(last(noPortfolio));
      });

      it("only Portfolio savings: Simple adds no retirement contributions", () => {
        const base = overflowInput();
        const onlyPortfolio: ProjectionInput = {
          ...base,
          // What the payload sets for such a household (no retirement
          // contributions, real pay): a 0% retirement rate.
          accumulationDefaults: {
            ...base.accumulationDefaults,
            contributionRate: 0,
          },
          contributionSpecs: [portfolioSpec],
        };
        const noSavings: ProjectionInput = {
          ...onlyPortfolio,
          contributionSpecs: [],
        };
        expect(endBalances(onlyPortfolio)).toEqual(endBalances(noSavings));
      });

      it("a profile switch without its retirement-only amounts fails loudly", () => {
        const base = overflowInput();
        expect(() =>
          toSimpleTaxMode(
            {
              ...base,
              profileSwitches: [
                {
                  year: base.asOfDate.getFullYear() + 2,
                  contributionSpecs: [],
                  employerMatchRateByCategory: zero,
                  baseYearContributions: zero,
                  baseYearEmployerMatch: zero,
                  contributionRate: 0,
                },
              ],
            },
            parts,
          ),
        ).toThrow(/retirement-only amounts/);
      });

      it("the pot is tax-free: no capital-gains tax, NIIT, IRMAA or ACA check, whatever the filing status", () => {
        const base = overflowInput();
        const simple = toSimpleTaxMode(
          {
            ...base,
            returnRates: [{ label: "7%", rate: 0.07 }],
            filingStatus: "MFJ",
            enableIrmaaAwareness: true,
            enableAcaAwareness: true,
          },
          parts,
        );
        const decum = calculateProjection(simple).projectionByYear.filter(
          (y): y is EngineDecumulationYear => y.phase === "decumulation",
        );
        expect(decum.length).toBeGreaterThan(0);
        // The pot has grown well past its basis, so a table-based tax
        // would show up as soon as withdrawals start.
        expect(decum.some((y) => y.totalWithdrawal > 0)).toBe(true);
        for (const y of decum) {
          expect(y.taxCost).toBe(0);
          expect(y.irmaaCost).toBe(0);
          expect(y.niitAmount).toBe(0);
        }
      });

      it("collapses only retirement money into one tax-free pot", () => {
        const simple = toSimpleTaxMode(overflowInput(), parts);
        // The pot, and every other part at $0, all synthetic (no real
        // account behind them, so no per-account rows).
        expect(openingTotals(simple.individualAccounts).balances).toEqual({
          preTax: 0,
          taxFree: 0,
          hsa: 0,
          afterTax: 110000,
          afterTaxBasis: 110000,
        });
        expect(
          simple.individualAccounts.every((ia) => ia.origin === "synthetic"),
        ).toBe(true);
        expect(simple.brokerageGoals).toEqual([]);
        expect(
          simple.contributionSpecs!.some(
            (sp) => sp.parentCategory === "Portfolio",
          ),
        ).toBe(false);
      });

      it("states every spec's account as the synthetic pot, in the defaults and every switch", () => {
        const base = overflowInput();
        const retirementSpecs = base.contributionSpecs!.filter(
          (sp) => sp.parentCategory !== "Portfolio",
        );
        const simple = toSimpleTaxMode(
          {
            ...base,
            profileSwitches: [
              {
                year: base.asOfDate.getFullYear() + 5,
                contributionSpecs: retirementSpecs,
                employerMatchRateByCategory: zero,
                baseYearContributions: zero,
                baseYearEmployerMatch: zero,
                contributionRate: 0.2,
                retirementOnly: parts.defaults,
              },
            ],
          },
          parts,
        );
        const specs = [
          ...simple.contributionSpecs!,
          ...simple.profileSwitches!.flatMap((sw) => sw.contributionSpecs),
        ];
        expect(specs.length).toBeGreaterThan(2);
        expect(specs.map((sp) => sp.account.kind)).toEqual(
          specs.map(() => "synthetic"),
        );
        // A spec keeps its own identity.
        expect(
          simple.contributionSpecs!.map((sp) => sp.contributionAccountId),
        ).toEqual(retirementSpecs.map((sp) => sp.contributionAccountId));
      });
    });

    it("Portfolio money stays Portfolio: the ramp and a Brokerage-page lump sum", () => {
      const base = overflowInput();
      const year = base.asOfDate.getFullYear() + 1;
      const portfolioBal = (input: ProjectionInput) =>
        (
          calculateProjection(input).projectionByYear.find(
            (y) => y.year === year,
          )!.individualAccountBalances ?? []
        )
          .filter((a) => a.parentCategory === "Portfolio")
          .reduce((t, a) => t + a.balance, 0);
      const without = portfolioBal(base);
      // The Brokerage page's yearly contribution increase.
      expect(
        portfolioBal({ ...base, brokerageContributionRamp: 1000 }) - without,
      ).toBeCloseTo(1000, 0);
      // A Brokerage-page lump sum with no account named.
      expect(
        portfolioBal({
          ...base,
          accumulationOverrides: [
            {
              year,
              lumpSums: [
                {
                  amount: 20000,
                  targetAccount: "brokerage",
                  targetParentCategory: "Portfolio",
                },
              ],
            },
          ] satisfies ProjectionInput["accumulationOverrides"],
        }) - without,
      ).toBeCloseTo(20000, 0);
    });
  });
});
