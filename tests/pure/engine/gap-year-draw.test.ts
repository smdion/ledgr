/**
 * Years before withdrawals start: spending the pay doesn't cover comes out of
 * the accounts. Fictional households; see gap-year-draw.ts.
 */
import { assert, describe, expect, it } from "vitest";
import { calculateProjection, gapUnmetNeedMaterial } from "@/lib/pure/engine";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import {
  toSimpleTaxMode,
  type SimpleTaxModeParts,
} from "@/lib/pure/tax/simple-tax-mode";
import { acct, household } from "../fixtures/two-person-household";
import {
  annRoth,
  boMatch,
  boSavingSpecs,
  couple,
  payrollTax,
  people,
  portfolioRoth,
  portfolioSavingSpecs,
  returnRates,
  stoppedZeroRateCouple,
} from "../fixtures/gap-year-couple";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { planJobs } from "../fixtures/plan-jobs";
import { noteTexts } from "../../helpers/note-texts";

const year = (i: ProjectionInput, y: number) => {
  const row = calculateProjection(i).projectionByYear.find(
    (r) => r.year === y,
  )!;
  assert(row.phase === "accumulation");
  return row;
};
const rampOf = (row: ReturnType<typeof year>) =>
  row.sliceTotals.reduce((sum, s) => sum + (s.rampContribution ?? 0), 0);

describe("a gap year's material unmet need", () => {
  // SHORTFALL_MATERIALITY: $50, or 1% of the need when that is more.
  it.each([
    [1000, 49.99, false],
    [1000, 50, true],
    [60000, 599.99, false],
    [60000, 600, true],
  ])("need %s with %s unmet: %s", (need, unmetNeed, material) => {
    expect(gapUnmetNeedMaterial({ need, unmetNeed })).toBe(material);
  });
});

describe("gap-year draw", () => {
  it("draws nothing while both work", () => {
    expect(year(couple(), 2029).gapDraw).toBeUndefined();
  });

  it("draws what the remaining pay doesn't cover, with tax on top", () => {
    const { gapDraw } = year(couple(), 2031);
    assert(gapDraw);
    // $60k gross leaves well under the $100k budget.
    expect(gapDraw.need).toBeGreaterThan(40000);
    expect(gapDraw.need).toBeLessThan(60000);
    expect(gapDraw.withdrawal).toBeCloseTo(gapDraw.need + gapDraw.taxCost, -1);
    expect(gapDraw.unmetNeed).toBeLessThan(5);
  });

  it("the balance falls by the draw against the same plan with enough pay", () => {
    const covered = couple({
      annualExpenses: 40000,
      decumulationAnnualExpenses: 40000,
    });
    expect(year(covered, 2031).gapDraw).toBeUndefined();
    expect(year(couple(), 2034).retirementBalance).toBeLessThan(
      year(covered, 2034).retirementBalance,
    );
  });

  it("a job ending before its holder retires is a gap too", () => {
    const single = household([acct("Ann IRA", "ira", 900000, 1)], {
      asOfDate: new Date("2026-01-01"),
      currentAge: 62,
      birthYear: 1964,
      perPersonBirthYears: [1964],
      socialSecurityEntries: undefined,
      retirementYear: 2036,
      projectionEndYear: 2045,
      currentSalary: 80000,
      salaryGrowthRate: 0,
      annualExpenses: 60000,
      decumulationAnnualExpenses: 60000,
      inflationRate: 0,
      returnRates,
      salaryPersonId: 1,
      jobs: planJobs({ 1: { pay: 80_000, end: 2028 } }),
    });
    expect(year(single, 2028).gapDraw).toBeUndefined();
    expect(year(single, 2030).gapDraw?.need).toBeCloseTo(60000, -2);
  });

  it("a job that hasn't started pays nothing yet: the year draws what the other's pay leaves", () => {
    const input = couple({
      retirementYearByPerson: undefined,
      jobs: planJobs({ 2: { pay: 60_000, start: 2032 } }),
    });
    // Ann's $100,000 brings home $72,350 of the $100,000 budget (flat 20% and payroll tax), less
    // a cent a check here and there.
    expect(year(input, 2030).gapDraw?.need).toBeCloseTo(27650, 0);
    expect(year(input, 2032).gapDraw).toBeUndefined();
  });

  it("a year with everyone at work draws too, when the budget is over take-home", () => {
    // $160,000 of pay brings home $115,760 (20% and 7.65%): a $120,000 budget is $4,240 short.
    const input = couple({ annualExpenses: 120_000 });
    expect(year(input, 2028).gapDraw?.need).toBeCloseTo(4240, 0);
    expect(year(input, 2028).savingStopped).toBeUndefined();
  });

  it("with no budget there is no spending to fall short of", () => {
    const input = couple({ annualExpenses: 0 });
    expect(year(input, 2028).gapDraw).toBeUndefined();
    expect(year(input, 2031).gapDraw).toBeUndefined();
  });

  it("a job with a last day pays until it, whatever retirement age is typed", () => {
    // Ann's typed year is 2030; her $30,000 job runs to the end of 2032.
    const input = couple({
      salaryByPerson: { 1: 30_000, 2: 60_000 },
      currentSalary: 90_000,
      jobs: planJobs({
        1: { pay: 30_000, end: 2032 },
        2: { pay: 60_000 },
      }),
    });
    expect(year(input, 2032).gapDraw?.pay).toBe(90_000);
    expect(year(input, 2033).gapDraw?.pay).toBe(60_000);
  });

  it("money locked until 59½ pays what nothing else can, its 10% on top", () => {
    const input = couple({}, [
      {
        ...acct("Ann Roth 401k", "401k", 800000, 1, "taxFree"),
        ruleOf55: {
          eligible: false,
          separationYear: null,
          source: "active" as const,
          knownFutureSeparationYear: 2030,
        },
      },
    ]);
    const { gapDraw } = year(input, 2031);
    assert(gapDraw);
    // Ann separated at 54, under the Rule of 55 age, and holds only this
    // plan: the draw covers the need, its income tax and at least 10%.
    expect(gapDraw.unmetNeed).toBe(0);
    expect(gapDraw.withdrawal - gapDraw.taxCost).toBeCloseTo(gapDraw.need, 0);
    expect(gapDraw.taxCost).toBeGreaterThan(0.1 * gapDraw.withdrawal);
  });

  it("a need no account can cover fails the plan rather than passing silently", () => {
    const broke = couple({}, [acct("Ann 401k", "401k", 100, 1)]);
    const outcome = assessPlan(calculateProjection(broke));
    expect(outcome.succeeded).toBe(false);
    expect(outcome.failureYear).toBe(2030);
    expect(outcome.failureReason).toBe("shortfall");
  });
});

describe("the household's choices for these years", () => {
  it("stop saving: no contributions, so less to draw", () => {
    const contributionSpecs = boSavingSpecs;
    const employerMatchRateByCategory = boMatch;
    const saving = year(
      couple({ contributionSpecs, employerMatchRateByCategory }),
      2031,
    );
    const stopped = year(
      couple({
        contributionSpecs,
        employerMatchRateByCategory,
        gapYearStopSaving: true,
      }),
      2031,
    );
    expect(saving.totalEmployer).toBeGreaterThan(0);
    expect(saving.totalEmployee).toBeGreaterThan(0);
    expect(stopped.totalEmployee).toBe(0);
    expect(stopped.totalEmployer).toBe(0);
    expect(stopped.savingStopped).toBe(true);
    expect(stopped.gapDraw!.need).toBeLessThan(saving.gapDraw!.need);
    const before = year(
      couple({ contributionSpecs, gapYearStopSaving: true }),
      2029,
    );
    expect(before.totalEmployee).toBeGreaterThan(0);
  });

  it("stop saving with no contribution specs: nothing saved, no match", () => {
    const match = {
      "401k": 0.04,
      "403b": 0,
      hsa: 0,
      ira: 0,
      brokerage: 0,
    };
    const run = (stop: boolean) => {
      const base = couple({ employerMatchRateByCategory: match });
      return year(
        {
          ...base,
          gapYearStopSaving: stop,
          accumulationDefaults: {
            ...base.accumulationDefaults,
            contributionRate: 0.1,
          },
        },
        2031,
      );
    };
    expect(run(false).totalEmployer).toBeGreaterThan(0);
    const stopped = run(true);
    expect(stopped.totalEmployee).toBe(0);
    expect(stopped.totalEmployer).toBe(0);
  });
});

describe("a stopped year that is also a 0% year", () => {
  // Stopping saving takes precedence over the 0% row. Pins today's figures,
  // so the 0% ceiling can't reach a stopped year's specs.
  const run = () => year(stoppedZeroRateCouple(), 2031);

  it("saves nothing, gets no match, and no rate ceiling scales the year", () => {
    const stopped = run();
    expect(stopped.savingStopped).toBe(true);
    expect(stopped.totalEmployee).toBe(0);
    expect(stopped.totalEmployer).toBe(0);
    expect(stopped.rateCeilingScale).toBeNull();
    // The draw covers the budget with nothing taken out for saving.
    expect(stopped.gapDraw!.contributions).toBe(0);
    expect(stopped.gapDraw!.need).toBe(56590);
    expect(stopped.gapDraw!.withdrawal).toBe(56590);
    expect(stopped.retirementBalance).toBe(1042073.51);
  });
});

describe("what goes into a gap year's shortfall", () => {
  const needIn = (i: ProjectionInput) => year(i, 2031).gapDraw?.need ?? 0;

  it("a retired spouse's Social Security comes off it", () => {
    const paid = people.map((p) =>
      p.personId === 1 ? { ...p, annualAmount: 24000, startAge: 50 } : p,
    );
    expect(needIn(couple({ socialSecurityEntries: paid }))).toBeLessThan(
      needIn(couple()) - 15000,
    );
  });

  it("contribution lines in the budget aren't counted twice", () => {
    const withLines = couple({ budgetContributionLines: 10000 });
    expect(needIn(couple()) - needIn(withLines)).toBeCloseTo(10000, -1);
  });

  it("a loan ending doesn't shrink the contribution lines", () => {
    const input = (lines: number) =>
      couple({
        budgetContributionLines: lines,
        expenseEndings: [{ year: 2028, accumulation: 20000, decumulation: 0 }],
      });
    expect(needIn(input(0)) - needIn(input(10000))).toBeCloseTo(10000, -1);
  });

  it("a typed year's figure stays as typed", () => {
    const typed = (lines: number) =>
      couple({
        budgetOverrides: [{ year: 2030, value: 9000 }],
        budgetContributionLines: lines,
      });
    expect(needIn(typed(10000))).toBe(needIn(typed(0)));
  });

  it("Social Security payroll tax stops at the wage base", () => {
    const high = { 1: 100000, 2: 400000 };
    const input = (base: number) =>
      couple(
        {
          salaryByPerson: high,
          currentSalary: 500000,
          annualExpenses: 400000,
          decumulationAnnualExpenses: 400000,
        },
        undefined,
        { ...payrollTax, socialSecurityWageBase: base },
      );
    expect(needIn(input(180000))).toBeLessThan(needIn(input(400000)));
  });

  it("Additional Medicare withheld takes 0.9% of the wages past the threshold: 1,350 on Bo's 400,000", () => {
    const input = (additionalMedicare?: { rate: number; threshold: number }) =>
      couple(
        {
          salaryByPerson: { 1: 100000, 2: 400000 },
          currentSalary: 500000,
          annualExpenses: 400000,
          decumulationAnnualExpenses: 400000,
        },
        undefined,
        { ...payrollTax, additionalMedicare },
      );
    const surtax = { rate: 0.009, threshold: 250000 };
    expect(needIn(input(surtax)) - needIn(input())).toBeCloseTo(1350, 2);
  });

  it("the draw comes out before the year's growth", () => {
    const drawn = year(couple(), 2031);
    const kept = year(
      couple({ annualExpenses: 40000, decumulationAnnualExpenses: 40000 }),
      2031,
    );
    const gap = kept.retirementBalance - drawn.retirementBalance;
    expect(gap).toBeGreaterThan(drawn.gapDraw!.withdrawal);
  });
});

describe("gap-year draw from Roth past the Rule of 55 age", () => {
  it("pays ordinary tax on the growth", () => {
    const account = {
      ...acct("Ann Roth 401k", "401k", 800000, 1, "taxFree"),
      ruleOf55: {
        eligible: false,
        separationYear: null,
        source: "active" as const,
        knownFutureSeparationYear: 2030,
      },
    };
    const input = couple(
      {
        birthYear: 1973,
        currentAge: 53,
        perPersonBirthYears: [1973, 1973],
        socialSecurityEntries: people.map((p) => ({ ...p, birthYear: 1973 })),
      },
      [account],
    );
    const { gapDraw } = year(input, 2031);
    assert(gapDraw);
    expect(gapDraw.withdrawal).toBeGreaterThan(gapDraw.need);
    expect(gapDraw.taxCost).toBeGreaterThan(0);
  });
});

// Direct pins (behavior baseline, v0.10.0): the gap year's tax figures and
// draw, as runGapYearDraw writes them on the year row. The tests above
// check relations; these PIN CURRENT BEHAVIOR to the cent, so a reshape of
// gap-year-draw.ts can't move a figure unseen. Not checked answers.
describe("gap-year figures (pins current behavior)", () => {
  const figures = (input: ProjectionInput, y = 2031) => {
    const d = year(input, y).gapDraw;
    assert(d);
    const { slots, ...numbers } = d;
    return {
      ...numbers,
      slots: slots
        .filter((s) => s.withdrawal !== 0)
        .map((s) => [
          s.category,
          s.traditionalWithdrawal,
          s.rothWithdrawal,
          s.withdrawal,
        ]),
    };
  };

  it("Ann retired, Bo working: drawn from Ann's Roth IRA", () => {
    expect(figures(couple())).toEqual({
      contributions: 0,
      need: 56590,
      pay: 60000,
      slots: [["ira", 0, 56590, 56590]],
      spending: 100000,
      ssIncome: 0,
      taxCost: 0,
      taxOnIncome: 16590,
      paycheckDeductions: 0,
      unmetNeed: 0,
      withdrawal: 56590,
    });
  });

  it("with Ann's Social Security paid", () => {
    const paid = people.map((p) =>
      p.personId === 1 ? { ...p, annualAmount: 24000, startAge: 50 } : p,
    );
    expect(figures(couple({ socialSecurityEntries: paid }))).toEqual({
      contributions: 0,
      need: 36670,
      pay: 60000,
      slots: [["ira", 0, 36670, 36670]],
      spending: 100000,
      ssIncome: 24000,
      taxCost: 0,
      taxOnIncome: 20670,
      paycheckDeductions: 0,
      unmetNeed: 0,
      withdrawal: 36670,
    });
  });

  it("Traditional money past 59½: ordinary tax on the draw on top of Bo's pay", () => {
    const accounts = [
      acct("Ann IRA", "ira", 600000, 1),
      acct("Bo Brokerage", "brokerage", 100000, 2, "afterTax"),
    ];
    const input = couple(
      {
        birthYear: 1966,
        currentAge: 60,
        perPersonBirthYears: [1966, 1966],
        socialSecurityEntries: people.map((p) => ({ ...p, birthYear: 1966 })),
      },
      accounts,
    );
    // Grossed up, the draw nets exactly the 56,590 need: 70,737.50 less its
    // tax of 14,147.50, nothing unmet.
    expect(figures(input)).toEqual({
      contributions: 0,
      need: 56590,
      pay: 60000,
      slots: [["ira", 70737.5, 0, 70737.5]],
      spending: 100000,
      ssIncome: 0,
      taxCost: 14147.5,
      taxOnIncome: 16590,
      paycheckDeductions: 0,
      unmetNeed: 0,
      withdrawal: 70737.5,
    });
  });
});

// A gap year's draw covers spending only: its Portfolio saving is funded
// from the pay left after spending; only the part a draw would have to
// fund is skipped, with a warning. Worked by hand from the rule: in 2031
// Bo's $60,000 pay carries $16,590 of tax and payroll tax (the year's own
// figure, pinned above), so $43,410 is left before spending. Bo saves
// $6,000 a year to a Portfolio-parented Roth IRA (after tax, so the saving
// doesn't change the year's tax).
describe("a gap year's Portfolio saving", () => {
  const contributionSpecs = portfolioSavingSpecs;
  const run = (annualExpenses: number) => {
    const row = year(
      couple({ contributionSpecs, annualExpenses }, [
        annRoth(),
        acct("Bo Brokerage", "brokerage", 400000, 2, "afterTax"),
        portfolioRoth,
      ]),
      2031,
    );
    const saved = row.individualAccountBalances.find(
      (a) => a.name === "Bo Portfolio Roth",
    )?.contribution;
    const skipWarning = noteTexts(row.warnings).find((w) =>
      w.includes("saving skipped"),
    );
    return { row, saved, skipWarning };
  };

  it("pay that covers the saving: all of it saved, nothing drawn", () => {
    // $43,410 − $30,000 spending = $13,410 left, over the $6,000.
    const { row, saved, skipWarning } = run(30000);
    expect(saved).toBe(6000);
    expect(row.totalEmployee).toBe(6000);
    expect(row.gapDraw).toBeUndefined();
    expect(skipWarning).toBeUndefined();
  });

  it("pay that covers part: that part saved, the rest skipped and warned", () => {
    // $43,410 − $40,000 = $3,410 saved; $2,590 skipped, not drawn.
    const { row, saved, skipWarning } = run(40000);
    expect(saved).toBe(3410);
    expect(row.totalEmployee).toBe(3410);
    expect(row.gapDraw).toBeUndefined();
    expect(skipWarning).toBe(
      "2031: $2,590 of saving skipped: the pay left after spending doesn't cover it, and a working year draws for spending only.",
    );
  });

  it("pay that covers none of it: all skipped and warned, the draw is spending only", () => {
    // $43,410 − $100,000 = −$56,590: nothing saved; the draw is the
    // $56,590 spending needs; the $6,000 isn't drawn.
    const { row, saved, skipWarning } = run(100000);
    expect(saved ?? 0).toBe(0);
    expect(row.totalEmployee).toBe(0);
    expect(row.gapDraw?.need).toBe(56590);
    expect(row.gapDraw?.contributions).toBe(0);
    expect(skipWarning).toContain("2031: $6,000 of saving skipped");
  });

  it("a working year saves it all", () => {
    expect(year(couple({ contributionSpecs }), 2029).totalEmployee).toBe(6000);
  });
});

// The plan starts on January 1, a payday on twice-a-month pay, so 23 of the year's 24 checks are
// left: Bo's $6,000 a year 401(k) puts in 6,000 × 23/24 = $5,750, whether or not the household's
// pay covers its other saving: $6,000 a year from the bank, in Portfolio money.
describe("the first year's paycheck saving when other saving is cut", () => {
  const checksLeft = { share: 23 / 24, paid: 1 / 24, left: 5750, over: 0 };
  const bo401k = acct("Bo 401k", "401k", 0, 2);
  const contributionSpecs = [
    {
      ...boSavingSpecs[0]!,
      salaryFraction: 0.375,
      employerShare: 0,
      partYear: { 2026: checksLeft },
    },
    {
      ...portfolioSavingSpecs[0]!,
      contributionAccountId: 2,
      outsidePayroll: true,
    },
  ] satisfies ProjectionInput["contributionSpecs"];
  const run = (annualExpenses: number) => {
    const row = year(
      couple(
        {
          contributionSpecs,
          annualExpenses,
          baseYearContributions: {
            "401k": 6000,
            "403b": 0,
            hsa: 0,
            ira: 6000,
            brokerage: 0,
          },
          baseYearEmployerMatch: {
            "401k": 0,
            "403b": 0,
            hsa: 0,
            ira: 0,
            brokerage: 0,
          },
        },
        [annRoth(), bo401k, portfolioRoth],
      ),
      2026,
    );
    const put = (category: "401k" | "ira") =>
      row.slots.find((s) => s.category === category)?.employeeContrib;
    const portfolioSlots = row.slots.reduce(
      (sum, s) => sum + (s.portfolioContrib ?? 0),
      0,
    );
    return {
      paycheck: put("401k"),
      bank: put("ira"),
      portfolioSlots,
      isCut: noteTexts(row.warnings).some((w) => w.includes("saving skipped")),
    };
  };

  it("counts the paychecks left when the pay covers it all", () => {
    expect(run(60_000)).toMatchObject({
      paycheck: 5750,
      bank: 6000,
      isCut: false,
    });
  });

  it("counts the paychecks left when some of it is cut", () => {
    const { paycheck, bank, portfolioSlots, isCut } = run(108_000);
    expect(isCut).toBe(true);
    expect(paycheck).toBe(5750);
    expect(bank).toBeGreaterThan(0);
    expect(bank).toBeLessThan(6000);
    expect(portfolioSlots).toBe(bank);
  });
});

// The same $6,000 a year, into Bo's stock plan (ESPP) with a $1,200 discount.
// The plan's discount comes only with a purchase, so a skipped part of the
// purchase loses its part of the discount.
describe("a gap year's stock-plan discount", () => {
  const plan = {
    ...acct("Bo ESPP", "brokerage", 20000, 2, "afterTax"),
    parentCategory: "Portfolio",
  };
  const purchase = {
    ...portfolioSavingSpecs[0]!,
    category: "brokerage" as const,
    name: "Bo ESPP",
    taxTreatment: "after_tax" as const,
    employerShare: 1,
    account: paysInto(withAccountId(plan)),
  };
  const run = (
    annualExpenses: number,
    contributionSpecs: ProjectionInput["contributionSpecs"] = [purchase],
    match = 1200,
    accounts = [annRoth(), plan],
    more: Partial<ProjectionInput> = {},
  ) => {
    const row = year(
      couple(
        {
          contributionSpecs,
          employerMatchRateByCategory: {
            ...boMatch,
            "401k": 0,
            brokerage: match / 160000,
          },
          annualExpenses,
          ...more,
        },
        accounts,
      ),
      2031,
    );
    const held = (name: string) =>
      row.individualAccountBalances.find((a) => a.name === name);
    return {
      row,
      specs: contributionSpecs ?? [],
      bought: held(plan.name)?.contribution,
      discount: held(plan.name)?.employerMatch,
      retirementMatch: held("Retirement Brokerage")?.employerMatch,
    };
  };

  it("a whole purchase keeps the whole discount", () => {
    const { row, bought, discount } = run(30000);
    expect(bought).toBe(6000);
    expect(discount).toBe(1200);
    expect(row.totalEmployer).toBe(1200);
  });

  it("a part-skipped purchase keeps the discount on what was bought", () => {
    // $3,410 of $6,000 bought: 1,200 × 3,410 ÷ 6,000 = $682.
    const { row, bought, discount } = run(40000);
    expect(bought).toBe(3410);
    expect(discount).toBe(682);
    expect(row.totalEmployer).toBe(682);
  });

  it("a skipped purchase has no discount", () => {
    const { row, bought, discount } = run(100000);
    expect(bought ?? 0).toBe(0);
    expect(discount ?? 0).toBe(0);
    expect(row.totalEmployer).toBe(0);
  });

  it("flat employer money, owed whatever is saved, stays whole", () => {
    const flat = [{ ...purchase, matchNeedsContribution: false }];
    expect(run(100000, flat).row.totalEmployer).toBe(1200);
  });

  // The same plan beside a Retirement brokerage row of $6,000 with its own
  // $1,200 match: each parent's money keeps its own match.
  describe("beside a matched Retirement row", () => {
    const brokerage = acct("Retirement Brokerage", "brokerage", 20000, 2);
    const retirement = { ...brokerage, taxType: "afterTax" as const };
    const beside = (
      annualExpenses: number,
      personId: number,
      more: Partial<ProjectionInput> = {},
    ) =>
      run(
        annualExpenses,
        [
          { ...purchase, employerShare: 0.5 },
          {
            ...purchase,
            name: "Retirement Brokerage",
            personId,
            parentCategory: "Retirement",
            employerShare: 0.5,
            contributionAccountId: 2,
            account: paysInto(withAccountId(retirement)),
          },
        ],
        2400,
        [annRoth(), plan, retirement],
        more,
      );

    it("a skipped purchase leaves the Retirement match whole", () => {
      const { discount, retirementMatch } = beside(100000, 2);
      expect(discount ?? 0).toBe(0);
      expect(retirementMatch).toBe(1200);
    });

    it("a part-skipped purchase cuts only its own discount", () => {
      // $43,410 − $6,000 to Retirement − $34,000 = $3,410 of $6,000 bought.
      const { bought, discount, retirementMatch } = beside(34000, 2);
      expect(bought).toBe(3410);
      expect(discount).toBe(682);
      expect(retirementMatch).toBe(1200);
    });

    it("the retired person's match stops, and takes none of the discount", () => {
      const { discount, retirementMatch } = beside(30000, 1);
      expect(discount).toBe(1200);
      expect(retirementMatch ?? 0).toBe(0);
    });

    // Bo works 6 months of 2035, so his discount is $600. Ann left in 2030.
    it("a mid-year retirement keeps the discount out of the retired person's account", () => {
      const { projectionByYear } = calculateProjection(
        couple(
          {
            contributionSpecs: beside(0, 1).specs,
            employerMatchRateByCategory: {
              ...boMatch,
              "401k": 0,
              brokerage: 0.015,
            },
            retirementYearWorkMonths: { 2: 6 },
          },
          [annRoth(), plan, retirement],
        ),
      );
      const accounts = projectionByYear.find(
        (r) => r.year === 2035,
      )!.individualAccountBalances;
      const match = (name: string) =>
        accounts.find((a) => a.name === name)?.employerMatch ?? 0;
      expect(match(plan.name)).toBe(600);
      expect(match("Retirement Brokerage")).toBe(0);
    });

    it("a pause with no saving set up pays no match", () => {
      const base = couple();
      const row = year(
        {
          ...base,
          contributionSpecs: [],
          employerMatchRateByCategory: boMatch,
          accumulationDefaults: {
            ...base.accumulationDefaults,
            contributionRate: 0.1,
          },
          accumulationOverrides: [{ year: 2028, contributionRate: 0 }],
        },
        2028,
      );
      expect(row.totalEmployer).toBe(0);
    });

    // A pause with both at work. Ann's $1,200 is flat and her pay has doubled,
    // so $2,400 of it is paid; Bo's $1,200 needs his saving, so it stops.
    it("a pause outside a gap year keeps each person's flat money at their own pay", () => {
      const base = couple();
      const flat = beside(0, 1).specs.map((spec) => ({
        ...spec,
        parentCategory: "Retirement",
        matchNeedsContribution: spec.personId !== 1,
      }));
      const row = year(
        {
          ...base,
          contributionSpecs: flat,
          employerMatchRateByCategory: {
            ...boMatch,
            "401k": 0,
            brokerage: 0.015,
          },
          perPersonSalaryOverrides: [
            { personId: 1, year: 2028, value: 200000 },
          ],
          accumulationDefaults: {
            ...base.accumulationDefaults,
            contributionRate: 0.1,
          },
          accumulationOverrides: [{ year: 2028, contributionRate: 0 }],
        },
        2028,
      );
      expect(row.totalEmployer).toBe(2400);
    });

    it("a paused year stops the Retirement match, and the skipped discount too", () => {
      const { accumulationDefaults } = couple();
      const { row } = beside(100000, 2, {
        accumulationDefaults: {
          ...accumulationDefaults,
          contributionRate: 0.1,
        },
        accumulationOverrides: [{ year: 2031, contributionRate: 0 }],
      });
      expect(row.totalEmployer).toBe(0);
    });
  });

  // Bo is 55 in 2031: his HSA limit is 4,300 + 1,000 = $5,300, employer money
  // included. His Retirement HSA has a $1,000 match, so it takes $4,300 of the
  // $4,800 set, whether or not a Portfolio HSA beside it is skipped.
  it("a skipped row leaves the other row's match held whole against the limit", () => {
    const hsa = (name: string, parentCategory: string) => ({
      ...acct(name, "hsa", 0, 2, "hsa"),
      parentCategory,
    });
    const own = hsa("Bo HSA", "Retirement");
    const other = hsa("Bo Portfolio HSA", "Portfolio");
    const hsaRow = {
      ...purchase,
      category: "hsa" as const,
      taxTreatment: "hsa" as const,
      employerShare: 0.5,
    };
    const { row } = run(
      100000,
      [
        {
          ...hsaRow,
          name: own.name,
          parentCategory: "Retirement",
          value: 4800,
          baseAnnual: 4800,
          account: paysInto(withAccountId(own)),
        },
        {
          ...hsaRow,
          name: other.name,
          value: 500,
          baseAnnual: 500,
          contributionAccountId: 2,
          account: paysInto(withAccountId(other)),
        },
      ],
      0,
      [annRoth(), own, other],
      { employerMatchRateByCategory: { ...boMatch, "401k": 0, hsa: 0.0125 } },
    );
    const slot = row.slots.find((s) => s.category === "hsa")!;
    expect(slot.employerMatch).toBe(1000);
    expect(slot.employeeContrib).toBe(4300);
  });
});

// The brokerage ramp ($1,000 more each year, so $5,000 in 2031) is Portfolio
// saving, in a Portfolio brokerage or the projected one; retirement saving
// continues as configured.
describe("a gap year's brokerage ramp", () => {
  const ramp = { brokerageContributionRamp: 1000 };
  const skipped =
    "2031: $5,000 of saving skipped: the pay left after spending doesn't cover it, and a working year draws for spending only.";

  it("with no Portfolio brokerage it is Portfolio saving too: skipped and warned", () => {
    // $100,000 − ($60,000 − $16,590) = $56,590.
    const row = year(couple(ramp), 2031);
    expect(rampOf(row)).toBe(0);
    expect(row.gapDraw?.need).toBe(56590);
    expect(noteTexts(row.warnings)).toContain(skipped);
  });

  it("Simple mode saves no ramp", () => {
    const zero = { "401k": 0, "403b": 0, hsa: 0, ira: 0, brokerage: 0 };
    const parts: SimpleTaxModeParts = {
      retirementBuckets: {
        preTax: 0,
        taxFree: 400000,
        hsa: 0,
        afterTax: 400000,
        afterTaxBasis: 400000,
      },
      defaults: {
        baseYearContributions: zero,
        baseYearEmployerMatch: zero,
        employerMatchRateByCategory: zero,
        accountSplits: zero,
        taxSplits: {},
      },
    };
    const row = year(toSimpleTaxMode(couple(ramp), parts), 2031);
    expect(rampOf(row)).toBe(0);
    expect(
      noteTexts(row.warnings).some((w) => w.includes("saving skipped")),
    ).toBe(false);
  });

  it("landing in a Portfolio brokerage it is Portfolio saving: skipped and warned", () => {
    const row = year(
      couple(ramp, [
        annRoth(),
        acct("Bo Brokerage", "brokerage", 400000, 2, "afterTax"),
        {
          ...acct("Bo Portfolio", "brokerage", 20000, 2, "afterTax"),
          parentCategory: "Portfolio",
        },
      ]),
      2031,
    );
    expect(rampOf(row)).toBe(0);
    expect(row.gapDraw?.need).toBe(56590);
    expect(noteTexts(row.warnings)).toContain(skipped);
  });
});
