/**
 * Engine invariants as fixed examples: the spending raise, the strategy anchor
 * rate, retirement spending that ignores Portfolio money, penalty-locked money
 * and the Social Security switch on portfolio-sized strategies.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type {
  ProjectionInput,
  EngineDecumulationYear,
} from "@/lib/pure/engine/types";
import { WITHDRAWAL_STRATEGY_VALUES } from "@/lib/config/withdrawal-strategies";
import { onePerson } from "../../fixtures/engine-people";
import { engineInput, type FixtureInput } from "../fixtures/engine-input";
import { withAccountIds } from "../fixtures/engine-input";
import { AS_OF, makeFixture, makeInput } from "../fixtures/engine-arbitraries";

describe("engine invariants", () => {
  // -------------------------------------------------------------------------
  // 30. The raise leaves a non-raise strategy's spending alone
  // -------------------------------------------------------------------------

  describe("spending raise invariance", () => {
    it("Spending raise leaves spending and balances alone for strategies whose later years don't grow by the raise (it moves only their budget line)", () => {
      // Strategies that compute spending independently (from portfolio balance or
      // initial amount with real decline), not from orchestrator-inflated expenses
      const noRaiseStrategies = [
        "vanguard_dynamic",
        "constant_percentage",
        "endowment",
        "rmd_spending",
        "spending_decline",
      ] as const;

      for (const strategy of noRaiseStrategies) {
        const base = makeInput({
          postRetirementRaise: 0.0,
          decumulationDefaults: {
            ...makeInput().decumulationDefaults,
            withdrawalStrategy: strategy,
          },
        });
        const withRaise = makeInput({
          postRetirementRaise: 0.05,
          decumulationDefaults: {
            ...makeInput().decumulationDefaults,
            withdrawalStrategy: strategy,
          },
        });

        const resultA = calculateProjection(base);
        const resultB = calculateProjection(withRaise);

        const decA = resultA.projectionByYear.filter(
          (y) => y.phase === "decumulation",
        ) as EngineDecumulationYear[];
        const decB = resultB.projectionByYear.filter(
          (y) => y.phase === "decumulation",
        ) as EngineDecumulationYear[];

        expect(decA.length).toBe(decB.length);
        for (let i = 0; i < decA.length; i++) {
          expect(
            decA[i]!.projectedExpenses,
            `${strategy} year ${decA[i]!.year}: projectedExpenses should be identical regardless of the Spending raise`,
          ).toBeCloseTo(decB[i]!.projectedExpenses, 2);
          expect(
            decA[i]!.allAccountsBalance,
            `${strategy} year ${decA[i]!.year}: allAccountsBalance should be identical regardless of the Spending raise`,
          ).toBeCloseTo(decB[i]!.allAccountsBalance, 0);
        }
      }
    });

    it("Spending raise DOES affect strategies whose later years grow by the raise", () => {
      // Sanity check: strategies that use raise should produce different output
      const raiseStrategies = ["fixed", "forgo_inflation_after_loss"] as const;

      for (const strategy of raiseStrategies) {
        const base = makeInput({
          postRetirementRaise: 0.0,
          decumulationDefaults: {
            ...makeInput().decumulationDefaults,
            withdrawalStrategy: strategy,
          },
        });
        const withRaise = makeInput({
          postRetirementRaise: 0.05,
          decumulationDefaults: {
            ...makeInput().decumulationDefaults,
            withdrawalStrategy: strategy,
          },
        });

        const resultA = calculateProjection(base);
        const resultB = calculateProjection(withRaise);

        const decA = resultA.projectionByYear.filter(
          (y) => y.phase === "decumulation",
        ) as EngineDecumulationYear[];
        const decB = resultB.projectionByYear.filter(
          (y) => y.phase === "decumulation",
        ) as EngineDecumulationYear[];

        // At least one year should differ (the raise compounds over time)
        const anyDifferent = decA.some(
          (a, i) =>
            Math.abs(a.projectedExpenses - decB[i]!.projectedExpenses) > 1,
        );
        expect(
          anyDifferent,
          `${strategy}: the Spending raise should affect projectedExpenses`,
        ).toBe(true);
      }
    });
  });

  describe("the result's strategy anchor rate", () => {
    const run = (withdrawalStrategy: "guyton_klinger" | "fixed") =>
      calculateProjection(
        makeInput({
          decumulationDefaults: {
            ...makeInput().decumulationDefaults,
            withdrawalStrategy,
          },
        }),
      );

    it("is the anchor Guardrails captured, and null for a strategy with none", () => {
      expect(run("guyton_klinger").strategyAnchorRate).toBeGreaterThan(0);
      expect(run("fixed").strategyAnchorRate).toBeNull();
    });
  });

  describe("retirement spending ignores Portfolio money", () => {
    // Already retired (no contributions — only spending-sizing paths
    // involved). The extra $1M sits in a Portfolio-parented brokerage at the
    // same basis ratio as the household's brokerage, so nothing but the
    // Portfolio balance itself differs.
    const retiredFixture = (portfolio: number): FixtureInput => {
      const base = makeFixture({
        currentAge: 66,
        retirementYear: AS_OF.getFullYear(),
      });
      const individualAccounts = [
        {
          name: "401k",
          category: "401k" as const,
          taxType: "preTax" as const,
          startingBalance: 80000,
        },
        {
          name: "401k",
          category: "401k" as const,
          taxType: "taxFree" as const,
          startingBalance: 20000,
        },
        {
          name: "IRA",
          category: "ira" as const,
          taxType: "preTax" as const,
          startingBalance: 30000,
        },
        {
          name: "IRA",
          category: "ira" as const,
          taxType: "taxFree" as const,
          startingBalance: 20000,
        },
        {
          name: "HSA",
          category: "hsa" as const,
          taxType: "hsa" as const,
          startingBalance: 15000,
        },
        {
          name: "Retirement brokerage",
          category: "brokerage" as const,
          taxType: "afterTax" as const,
          startingBalance: 30000,
        },
      ].map((a): IndividualAccountInput => ({
        ...a,
        parentCategory: "Retirement",
      }));
      if (portfolio > 0)
        individualAccounts.push({
          name: "Long-term brokerage",
          category: "brokerage",
          taxType: "afterTax",
          startingBalance: portfolio,
          parentCategory: "Portfolio",
        });
      const basisRatio = 20000 / 30000;
      return {
        ...base,
        individualAccounts,
        startingBalances: {
          ...base.startingBalances,
          afterTax: 30000 + portfolio,
          afterTaxBasis: (30000 + portfolio) * basisRatio,
        },
        startingAccountBalances: {
          ...base.startingAccountBalances!,
          brokerage: {
            structure: "basis_tracking",
            balance: 30000 + portfolio,
            basis: (30000 + portfolio) * basisRatio,
          },
        },
      };
    };
    const retired = (portfolio: number) =>
      engineInput(retiredFixture(portfolio));
    const spending = (input: ProjectionInput) =>
      calculateProjection(input)
        .projectionByYear.filter((y) => y.phase === "decumulation")
        .slice(0, 10)
        .map((y) => y.projectedExpenses);

    it("the two balances: retirement money is every account minus the Portfolio ones", () => {
      for (const y of calculateProjection(retired(1_000_000))
        .projectionByYear) {
        const portfolio = y.individualAccountBalances
          .filter((a) => a.parentCategory === "Portfolio")
          .reduce((t, a) => t + a.balance, 0);
        expect(y.retirementBalance, `${y.year}`).toBeCloseTo(
          Math.max(0, y.allAccountsBalance - portfolio),
          0,
        );
      }
    });

    it("running out means retirement money running out, whatever Portfolio holds", () => {
      // No HSA: it isn't drawn for general spending here, so it would keep
      // the balance above $1 (unmet need is the plan judge's business).
      const spendy = (portfolio: number): ProjectionInput => {
        const input = retiredFixture(portfolio);
        return engineInput({
          ...input,
          annualExpenses: 150000,
          decumulationAnnualExpenses: 150000,
          individualAccounts: input.individualAccounts!.filter(
            (a) => a.category !== "hsa",
          ),
          // Buckets that match the accounts (makeInput's are $10k off in
          // both pre-tax and tax-free).
          startingBalances: {
            ...input.startingBalances,
            hsa: 0,
            preTax: 110000,
            taxFree: 40000,
          },
          startingAccountBalances: {
            ...input.startingAccountBalances!,
            hsa: { structure: "single_bucket", balance: 0 },
          },
        });
      };
      const without = calculateProjection(spendy(0));
      const withPortfolio = calculateProjection(spendy(1_000_000));
      expect(without.retirementDepletionAge).not.toBeNull();
      expect(withPortfolio.retirementDepletionAge).toBe(
        without.retirementDepletionAge,
      );
      // The Portfolio money is still there (it's never spent in retirement).
      const depleted = withPortfolio.projectionByYear.find(
        (y) => y.age === withPortfolio.retirementDepletionAge,
      )!;
      expect(depleted.retirementBalance).toBeLessThan(1);
      expect(depleted.allAccountsBalance).toBeGreaterThan(1_000_000);
    });

    it("every strategy sizes spending from retirement money only", () => {
      for (const strategy of WITHDRAWAL_STRATEGY_VALUES) {
        const withStrategy = (portfolio: number) => {
          const input = retired(portfolio);
          return {
            ...input,
            decumulationDefaults: {
              ...input.decumulationDefaults,
              withdrawalStrategy: strategy,
            },
          };
        };
        const without = spending(withStrategy(0));
        const withPortfolio = spending(withStrategy(1_000_000));
        without.forEach((v, i) =>
          expect
            .soft(withPortfolio[i], `${strategy}, year ${i + 1}`)
            .toBeCloseTo(v, 0),
        );
      }
    });

    it("Portfolio Traditional money isn't part of the Traditional share or the year-1 withdrawal", () => {
      // +$1M Traditional IRA tagged Portfolio (before RMD age, so RMDs —
      // which do count it — don't enter the first years).
      const withPortfolioIra = (): ProjectionInput => {
        const input = retiredFixture(0);
        return engineInput({
          ...input,
          individualAccounts: [
            ...input.individualAccounts!,
            {
              name: "Portfolio IRA",
              category: "ira",
              taxType: "preTax",
              startingBalance: 1_000_000,
              parentCategory: "Portfolio",
            },
          ],
          startingBalances: {
            ...input.startingBalances,
            preTax: input.startingBalances.preTax + 1_000_000,
          },
          startingAccountBalances: {
            ...input.startingAccountBalances!,
            ira: {
              structure: "roth_traditional",
              traditional: 1_030_000,
              roth: 20000,
            },
          },
        });
      };
      const firstYear = (input: ProjectionInput) =>
        calculateProjection(input).projectionByYear.find(
          (y): y is EngineDecumulationYear => y.phase === "decumulation",
        )!;
      const without = firstYear(retired(0));
      const withIra = firstYear(withPortfolioIra());
      expect(withIra.estTraditionalPortion).toBeGreaterThan(0);
      expect(withIra.estTraditionalPortion).toBeCloseTo(
        without.estTraditionalPortion!,
        6,
      );
      expect(withIra.targetWithdrawal).toBeCloseTo(
        without.targetWithdrawal!,
        0,
      );
    });
  });

  describe("penalty-locked money stays locked", () => {
    it("neither tax part of a locked 401(k) is drawn before 59½", () => {
      // Retired at 55; the 401(k) (no Rule of 55) holds Traditional and Roth
      // money, both locked until 59½; the brokerage is reachable.
      const base = makeInput({
        currentAge: 55,
        retirementYear: AS_OF.getFullYear(),
      });
      const k401 = {
        name: "401k",
        category: "401k" as const,
        ownerPersonId: 1,
        ownerName: "Alex",
        ruleOf55ForceIneligible: true,
        parentCategory: "Retirement",
      };
      const input: ProjectionInput = {
        ...base,
        decumulationDefaults: {
          ...base.decumulationDefaults,
          avoidPenalizedWithdrawals: true,
        },
        individualAccounts: withAccountIds([
          { ...k401, taxType: "preTax", startingBalance: 500000 },
          { ...k401, taxType: "taxFree", startingBalance: 50000 },
          {
            name: "Brokerage",
            category: "brokerage",
            taxType: "afterTax",
            startingBalance: 400000,
            startingBasis: 300000,
            parentCategory: "Retirement",
          },
        ]),
      };
      const firstYear = calculateProjection(input).projectionByYear.find(
        (y): y is EngineDecumulationYear => y.phase === "decumulation",
      )!;
      expect(
        firstYear.slots.find((sl) => sl.category === "401k")!.withdrawal,
      ).toBe(0);
      expect(firstYear.penaltyCost ?? 0).toBe(0);
      expect(firstYear.totalWithdrawal).toBeGreaterThan(0);
    });
  });
});

// ---------------------------------------------------------------------------
// Social Security in or on top of a portfolio-sized strategy's amount
// ---------------------------------------------------------------------------

describe("Social Security switch on portfolio-sized strategies", () => {
  const PORTFOLIO_SIZED = [
    "constant_percentage",
    "endowment",
    "vanguard_dynamic",
    "rmd_spending",
    "vpw",
  ] as const;

  const run = (
    strategy: (typeof PORTFOLIO_SIZED)[number],
    ssInAmount: boolean,
    extra: Partial<ProjectionInput["decumulationDefaults"]> = {},
  ) => {
    const base = makeInput();
    const input = makeInput({
      decumulationDefaults: {
        ...base.decumulationDefaults,
        withdrawalStrategy: strategy,
        strategyParams: { [strategy]: { ssInAmount } },
        ...extra,
      },
    });
    return calculateProjection(input)
      .projectionByYear.filter((y) => y.phase === "decumulation")
      .map((y) => y as EngineDecumulationYear);
  };

  for (const strategy of PORTFOLIO_SIZED) {
    it(`${strategy}, on (today's behavior): the amount is spending — funded years spend exactly it`, () => {
      for (const y of run(strategy, true)) {
        expect(y.withdrawalSized).toBe(false);
        if (y.unmetNeedMaterial || y.rmdExcessAmount > 0) continue;
        expect(Math.abs(y.spending - y.projectedExpenses)).toBeLessThan(1);
      }
    });

    it(`${strategy}, off (published): the amount leaves the portfolio and Social Security comes on top`, () => {
      const years = run(strategy, false);
      for (const y of years) {
        // Before the RMD age RMD Spending follows the budget: spending.
        if (!y.withdrawalSized) continue;
        expect(y.targetWithdrawal).toBeCloseTo(
          Math.min(y.projectedExpenses, y.targetWithdrawal),
          2,
        );
        expect(y.spending).toBeCloseTo(
          y.totalWithdrawal -
            y.taxCost -
            (y.penaltyCost ?? 0) -
            y.reinvested.rmd +
            y.ssIncome,
          1,
        );
      }
      if (strategy !== "rmd_spending")
        expect(years.some((y) => y.withdrawalSized && y.ssIncome > 0)).toBe(
          true,
        );
    });
  }

  it("once Social Security starts: on draws the amount less Social Security plus tax; off draws the amount itself", () => {
    const on = run("constant_percentage", true);
    const off = run("constant_percentage", false);
    const y = on.find((r) => r.ssIncome > 0)!;
    const z = off.find((r) => r.ssIncome > 0)!;
    expect(y.totalWithdrawal).toBeCloseTo(
      y.projectedExpenses - y.ssIncome + y.taxCost + (y.penaltyCost ?? 0),
      0,
    );
    expect(z.totalWithdrawal).toBeCloseTo(z.projectedExpenses, 2);
    expect(z.spending).toBeCloseTo(
      z.projectedExpenses - z.taxCost - (z.penaltyCost ?? 0) + z.ssIncome,
      0,
    );
  });

  it("an RMD bigger than the withdrawal: reinvested money isn't spending, spent money is", () => {
    const rmdInput = (handling: "reinvest" | "spend") => {
      const base = makeInput();
      return makeInput({
        currentAge: 76,
        retirementYear: AS_OF.getFullYear() - 1,
        projectionEndYear: AS_OF.getFullYear() + 9,
        currentSalary: 0,
        birthYear: AS_OF.getFullYear() - 76,
        socialSecurityAnnual: 30000,
        ssStartAge: 70,
        startingBalances: {
          preTax: 900000,
          taxFree: 50000,
          afterTax: 30000,
          afterTaxBasis: 15000,
          hsa: 10000,
        },
        startingAccountBalances: {
          "401k": {
            structure: "roth_traditional",
            traditional: 870000,
            roth: 30000,
          },
          "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
          hsa: { structure: "single_bucket", balance: 10000 },
          ira: {
            structure: "roth_traditional",
            traditional: 30000,
            roth: 20000,
          },
          brokerage: {
            structure: "basis_tracking",
            balance: 30000,
            basis: 15000,
          },
        },
        decumulationDefaults: {
          ...base.decumulationDefaults,
          withdrawalStrategy: "constant_percentage",
          // 2% of the portfolio — well under the RMD at 76.
          strategyParams: {
            constant_percentage: { withdrawalPercent: 0.02, floorPercent: 0.5 },
          },
          rmdExcessHandling: handling,
        },
      });
    };
    const first = (handling: "reinvest" | "spend") =>
      calculateProjection(rmdInput(handling)).projectionByYear.find(
        (y) => y.phase === "decumulation",
      ) as EngineDecumulationYear;
    const reinvest = first("reinvest");
    const spend = first("spend");
    expect(reinvest.withdrawalSized).toBe(true);
    expect(reinvest.rmdExcessAmount).toBeGreaterThan(0);
    expect(spend.spending - reinvest.spending).toBeCloseTo(
      reinvest.rmdExcessAmount,
      0,
    );
  });

  it("VPW sizes by the glide path's stock share and the younger spouse's age", () => {
    const base = makeInput();
    const vpwFirst = (over: Partial<FixtureInput>) =>
      calculateProjection(
        makeInput({
          decumulationDefaults: {
            ...base.decumulationDefaults,
            withdrawalStrategy: "vpw",
          },
          ...over,
        }),
      ).projectionByYear.find(
        (y) => y.phase === "decumulation",
      ) as EngineDecumulationYear;
    const share = (s: number) =>
      Object.fromEntries(
        Array.from({ length: 60 }, (_, i) => [40 + i, s]),
      ) as Record<number, number>;
    const bonds = vpwFirst({ stockShareByAge: share(0.3) });
    const stocks = vpwFirst({ stockShareByAge: share(0.7) });
    expect(stocks.targetWithdrawal).toBeGreaterThan(bonds.targetWithdrawal);
    // A younger spouse lowers the percentage.
    const retireYear = AS_OF.getFullYear() + (65 - 35);
    const couple = vpwFirst({
      stockShareByAge: share(0.3),
      perPersonBirthYears: [retireYear - 65, retireYear - 55],
      people: [...onePerson(retireYear - 65), ...onePerson(retireYear - 55, 2)],
    });
    expect(couple.targetWithdrawal).toBeLessThan(bonds.targetWithdrawal);
    expect(bonds.withdrawalSized).toBe(true);
  });

  it("running out fails the plan with the switch off as with it on (a binding floor)", () => {
    const base = makeInput();
    const run = (ssInAmount: boolean) =>
      calculateProjection(
        makeInput({
          returnRates: [{ label: "1%", rate: 0.01 }],
          decumulationDefaults: {
            ...base.decumulationDefaults,
            withdrawalStrategy: "constant_percentage",
            strategyParams: {
              constant_percentage: {
                withdrawalPercent: 0.12,
                floorPercent: 0.9,
                ssInAmount,
              },
            },
          },
        }),
      );
    expect(assessPlan(run(true)).succeeded).toBe(false);
    const off = run(false);
    expect(assessPlan(off).succeeded).toBe(false);
    // The need doesn't vanish with the money: every year after it's gone
    // still needs the strategy's amount (after tax), unmet.
    const gone = off.projectionByYear.filter(
      (y): y is EngineDecumulationYear =>
        y.phase === "decumulation" && y.retirementBalance < 1,
    );
    expect(gone.length).toBeGreaterThan(1);
    for (const y of gone.slice(1)) {
      expect(y.afterTaxNeed).toBeGreaterThan(0);
      expect(y.unmetNeedMaterial).toBe(true);
    }
  });
});
