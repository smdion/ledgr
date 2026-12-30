/**
 * Answer key, a retirement year split by month (decision D3): the engine's
 * side, fed its work months. The household is in
 * `answer-key-behaviors.test.ts`'s docblock.
 */
import { describe, expect, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import type { ContributionSpec } from "@/lib/pure/engine/types";
import { acct, household } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { planJobs } from "../fixtures/plan-jobs";
import { capsFromBaseLimits } from "../../helpers/irs-limit-caps";
import {
  bands,
  IRA,
  retiredRow,
  WORKING,
  years,
} from "./answer-key-behaviors-helpers";

describe("answer key: a retirement year split by month (decision D3, J26)", () => {
  // Ann retires in 2027 (year 1) after six work months: her job ends June
  // 30 (J26 (a): the last earner's end date in the retirement year; the
  // payload passes it as `retirementYearWorkMonths`, engine/D3 in
  // answer-key-payload.test.ts). D3: 2027 is a retirement year whose
  // retired months, July–December, are 6/12 of it. The retired share
  // spends 40,000 × 6/12 = 20,000 and is paid Social Security 12,000 ×
  // 6/12 = 6,000 (a working month's claimed benefit isn't counted, as no
  // working year counts it). IRMAA is charged for the retired share, as a
  // retired year 0's is (D2): the same tier, half the whole year's charge.
  // 2027 reads its own income (no retirement year is two back): a
  // 20,000,000 IRA's RMD, 862,068.97, is past 750,000, the top MFJ tier,
  // with the work months' pay or without it.
  const BIG_IRA = () => [acct("Traditional IRA", "ira", 20_000_000, 1)];
  const ssAnn = (annualAmount: number) => [
    {
      personId: 1,
      personName: "Ann",
      birthYear: 1948,
      startAge: 70,
      annualAmount,
    },
    {
      personId: 2,
      personName: "Bo",
      birthYear: 1961,
      startAge: 70,
      annualAmount: 0,
    },
  ];
  const splitYear = (workMonths: number | undefined) =>
    retiredRow(
      years(
        {
          ...WORKING,
          currentSalary: 1_000_000,
          retirementYear: 2027,
          decumulationAnnualExpenses: 40_000,
          socialSecurityEntries: ssAnn(12_000),
          irmaaOnTopOfBudget: true,
          ...(workMonths === undefined
            ? {}
            : { retirementYearWorkMonths: { 1: workMonths } }),
        },
        BIG_IRA(),
      ),
      2027,
    );
  it("engine/D3-retired-share [ENG-05] six work months: the year spends 20,000, is paid 6,000 and pays half the IRMAA", () => {
    const y = splitYear(6);
    const whole = splitYear(undefined);
    if (!(whole.irmaaCost > 0)) throw new Error("no IRMAA to share");
    cents(
      {
        share: y.proRateFraction ?? 1,
        spending: y.projectedExpenses,
        ss: y.ssIncome,
        irmaaShare: y.irmaaCost / whole.irmaaCost,
      },
      { share: 0.5, spending: 20_000, ss: 6_000, irmaaShare: 0.5 },
      0.0001,
    );
  });

  // The whole year is in the plan, work months and retired months alike,
  // so it grows a whole year: 5% (not (1.05)^(6/12) − 1, a retired year 0's
  // share of growth, whose earlier months are before the plan).
  it("engine/D3-growth-whole [ENG-05] the split year grows a whole year's 5%", () => {
    const y = retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2027,
          returnRates: [{ label: "5%", rate: 0.05 }],
          retirementYearWorkMonths: { 1: 6 },
        },
        IRA(),
      ),
      2027,
    );
    cents(y.returnRate * 100, 5);
  });

  // The work months are paid: 100,000 × 6/12 = 50,000, gross (no pre-tax
  // savings until the work months save). The pay isn't drawn for spending;
  // it sits in the year's income under the draw. Brackets 10% to 60,000,
  // then 30%, no deduction, so the year's tax reads by hand. Ann's 2026
  // RMD, taken in the working year 0 (decision D5), is 1,000,000 ÷ 24.1 =
  // 41,493.78 (Ann 78, Bo 65, Table II), leaving 958,506.22 at 0%. The
  // draw is the year's whole RMD, 958,506.22 ÷ 23.2 = 41,314.92 (Ann 79,
  // Bo 66), all Traditional. Stacked on the pay its tax is the year's tax
  // less the pay's own: (6,000 + 30% × (91,314.92 − 60,000)) − 5,000 =
  // 15,394.48 − 5,000 = 10,394.48 (alone, 10% × 41,314.92 = 4,131.49).
  it("engine/D3-work-pay-stacked [ENG-05] six work months are paid 50,000, not drawn; the draw's tax stacks on them: 10,394.48", () => {
    const y = retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2027,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 1: 6 },
        },
        IRA(),
        bands(60_000),
      ),
      2027,
    );
    cents(
      {
        pay: y.workPay?.total ?? 0,
        draw: y.totalTraditionalWithdrawal,
        tax: y.taxCost,
      },
      { pay: 50_000, draw: 41_314.92, tax: 10_394.48 },
      // The tax's last cent: the engine reads 10,394.47 from the half cent
      // it rounds (10,394.476).
      0.01,
    );
  });

  // Bo's accounts (66 in 2027: no RMD), so the draw is the need's. The
  // retired share needs 20,000 after tax. The bracket target is 10%, whose
  // band ends at 60,000; routing fills it from the Traditional IRA and
  // takes the rest from the Roth. The 50,000 of wages sit at the bottom of
  // the band, so 60,000 − 50,000 = 10,000 is Traditional, taxed at 10%:
  // 1,000, delivering 9,000; the Roth gives the other 11,000 (a band
  // that left the wages out would take all of it from Traditional,
  // 20,000 ÷ 0.9 = 22,222.22).
  it("engine/D3-work-pay-routing [ENG-05] the wages fill the bracket target's band first: 10,000 Traditional, 11,000 Roth", () => {
    const y = retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2027,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 1: 6 },
        },
        [
          acct("Bo IRA", "ira", 1_000_000, 2),
          acct("Bo Roth IRA", "ira", 1_000_000, 2, "taxFree"),
        ],
        bands(60_000, { rothBracketTarget: 0.1 }),
      ),
      2027,
    );
    cents(
      {
        traditional: y.totalTraditionalWithdrawal,
        roth: y.totalRothWithdrawal,
        tax: y.taxCost,
      },
      { traditional: 10_000, roth: 11_000, tax: 1_000 },
    );
  });

  // Bo's IRA and a 100,000 brokerage; conversions to the top of the 10%
  // band, here 120,000. The draw is 20,000 ÷ 0.9 = 22,222.22 (all within
  // the band on top of the 50,000 of wages). The year's income before the
  // conversion is 50,000 + 22,222.22 = 72,222.22, so the room is
  // 120,000 − 72,222.22 = 47,777.78, its tax 10%: 4,777.78 from the
  // brokerage (a room without the wages would be 97,777.78).
  it("engine/D3-work-pay-conversion [ENG-05] the conversion's room counts the wages: 47,777.78", () => {
    const y = retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2027,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 1: 6 },
        },
        [
          acct("Bo IRA", "ira", 1_000_000, 2),
          acct("Bo brokerage", "brokerage", 100_000, 2, "afterTax"),
        ],
        bands(120_000, {
          enableRothConversions: true,
          rothConversionTarget: 0.1,
        }),
      ),
      2027,
    );
    cents(
      {
        draw: y.totalTraditionalWithdrawal,
        converted: y.rothConversionAmount,
        conversionTax: y.rothConversionTaxCost,
      },
      { draw: 22_222.22, converted: 47_777.78, conversionTax: 4_777.78 },
    );
  });

  // The split year is a tax year with wages: the premium two years on
  // (2029, both on Medicare) reads its MAGI with them (42 USC 1395r(i)).
  // The same household with 10,000,000: 2027's RMD alone is that ÷ 23.2 =
  // 431,034.48, in the 410,000–750,000 band (MFJ); with six months of
  // 1,000,000 of pay, 500,000 more, it is past 750,000, the top tier. So
  // 2029's charge is the top tier's, above the charge with no work months.
  it("engine/D3-work-pay-irmaa [ENG-05] two years on, IRMAA reads the split year's MAGI with its wages: the top tier", () => {
    const premium2029 = (workMonths: number | undefined) =>
      retiredRow(
        years(
          {
            ...WORKING,
            currentSalary: 1_000_000,
            retirementYear: 2027,
            decumulationAnnualExpenses: 40_000,
            ...(workMonths === undefined
              ? {}
              : { retirementYearWorkMonths: { 1: workMonths } }),
          },
          [acct("Traditional IRA", "ira", 10_000_000, 1)],
        ),
        2029,
      ).irmaaCost;
    const top = premium2029(6);
    const band = premium2029(undefined);
    if (!(band > 0)) throw new Error("no IRMAA without the wages");
    cents({ higher: top > band ? 1 : 0 }, { higher: 1 });
  });

  // The work months save as a working year does, at their share, credited
  // at the year's start. Bo's pre-tax 401(k) is 20,000 a year and the
  // employer puts in 10% of pay, 10,000. Six work months put in 20,000 ×
  // 6/12 = 10,000 and are matched 10,000 × 6/12 = 5,000. Their wages leave
  // the 10,000 out (W-2): 50,000 − 10,000 = 40,000. The retired share needs
  // 20,000 after tax from Bo's accounts (66: no RMD). On 40,000 of wages
  // the 10% band (to 60,000) has 20,000 left, 18,000 after tax; the last
  // 2,000 at 30% is 2,000 ÷ 0.7 = 2,857.14. So the draw is 22,857.14 and its
  // tax 2,857.14 (saving nothing, 50,000 of wages: 25,714.29 and 5,714.29).
  // The solver sizes the draw to within a cent (gross-up-search.ts), so the
  // row's tax reads 2,857.15: a cent's tolerance.
  const SOLVER_CENT = 0.01;
  const bo401k = withAccountId(acct("Bo 401k", "401k", 0, 2));
  const boIra = () => acct("Bo IRA", "ira", 1_000_000, 2);
  const boSaving = (
    over: Partial<ContributionSpec> = {},
  ): ContributionSpec => ({
    category: "401k",
    name: "Bo 401k",
    method: "fixed_annual",
    value: 20_000,
    salaryFraction: 0,
    baseAnnual: 20_000,
    taxTreatment: "pre_tax",
    personId: 2,
    allocationPriority: 0,
    contributionScaling: "fixed_amount",
    contributionAccountId: 7,
    account: paysInto(bo401k),
    ...over,
  });
  const match401k = (rate: number) => ({
    "401k": rate,
    "403b": 0,
    hsa: 0,
    ira: 0,
    brokerage: 0,
  });
  const workMonths = (
    overrides: Parameters<typeof household>[1],
    accounts = [boIra(), bo401k],
  ) =>
    retiredRow(
      years(
        {
          ...WORKING,
          retirementYear: 2027,
          decumulationAnnualExpenses: 40_000,
          retirementYearWorkMonths: { 2: 6 },
          contributionSpecs: [boSaving()],
          employerMatchRateByCategory: match401k(0.1),
          ...overrides,
        },
        accounts,
        bands(60_000),
      ),
      2027,
    );
  const saved = (y: ReturnType<typeof workMonths>) =>
    y.workContributions ?? { employee: 0, employer: 0 };

  it("engine/D3-work-contributions [ENG-05] six work months put in 10,000, matched 5,000; their 40,000 of wages take the draw to 22,857.14, its tax 2,857.14", () => {
    const y = workMonths({});
    cents(
      { ...saved(y), draw: y.totalTraditionalWithdrawal, tax: y.taxCost },
      { employee: 10_000, employer: 5_000, draw: 22_857.14, tax: 2_857.14 },
      SOLVER_CENT,
    );
  });

  // Over the limit: configured 40,000 a year against the 23,500 limit (no
  // catch-up here), nine work months. Payroll takes 40,000 × 9/12 = 30,000
  // by the end of September but stops at the limit: min(23,500, 30,000) =
  // 23,500 (the limit prorated would be 17,625). The other 30,000 − 23,500 =
  // 6,500 is wages (IRC § 402(g)(1)). Bo's nine months pay 75,000, so wages
  // are 75,000 − 23,500 = 51,500, all in the 10% band: 650 of tax, and
  // 5,850 overflows to a brokerage (decision C4). The work months put in
  // 23,500 + 5,850 = 29,350 of employee money.
  it("engine/D3-work-contributions-limit [ENG-05] nine work months of a 40,000 row stop at the 23,500 limit: min(23,500, 30,000), and 6,500 less its tax overflows", () => {
    const y = workMonths({
      retirementYearWorkMonths: { 2: 9 },
      contributionSpecs: [
        boSaving({
          value: 23_500,
          baseAnnual: 23_500,
          configured: { value: 40_000, baseAnnual: 40_000 },
        }),
      ],
      irsLimitCaps: capsFromBaseLimits({
        baseLimits: {
          "401k": 23_500,
          "403b": 23_500,
          hsa: 4_300,
          ira: 7_000,
          brokerage: 0,
        },
        currentAge: 78,
      }),
    });
    cents(saved(y).employee, 29_350);
  });

  // The match follows year 0's rule: two 401(k) rows of 13,000 a year, each
  // holding half the employer's 8% of pay (8,000 a year). One is on its
  // job's schedule, 14 of its 26 checks by June 30; the other has none, so
  // its months, 6/12. Employee money 13,000 × 14/26 + 13,000 × 6/12 =
  // 7,000 + 6,500 = 13,500; the match 8,000 × (6/12 + ½ × (14/26 − 6/12)) =
  // 8,000 × 27/52 = 4,153.85.
  it("engine/D3-work-contributions-match [ENG-05] one row by its checks (14/26), one by months (6/12): 13,500 put in, matched 4,153.85", () => {
    const y = workMonths({
      contributionSpecs: [
        boSaving({
          value: 13_000,
          baseAnnual: 13_000,
          employerShare: 0.5,
          partYear: { 2027: { share: 14 / 26 } },
        }),
        boSaving({
          name: "Bo 401k (second row)",
          contributionAccountId: 8,
          value: 13_000,
          baseAnnual: 13_000,
          employerShare: 0.5,
        }),
      ],
      employerMatchRateByCategory: match401k(0.08),
    });
    cents(saved(y), { employee: 13_500, employer: 4_153.85 });
  });

  // A split year runs only the contribution steps of a working year. Its
  // brokerage ramp is reported, never credited (as every retirement
  // year's): the year's balances are the same with a 5,000 ramp.
  it("engine/D3-work-no-ramp [ENG-05] the work months credit no brokerage ramp", () => {
    const end = (ramp: number | undefined) =>
      workMonths({ brokerageContributionRamp: ramp }, [
        boIra(),
        bo401k,
        acct("Bo brokerage", "brokerage", 10_000, 2, "afterTax"),
      ]).allAccountsBalance;
    cents(end(5_000), end(undefined));
  });

  // The year's lump sums are its settlement's, whichever list holds them:
  // one of 30,000 saved in the working overrides for 2027 is credited once,
  // never by the work months as well.
  it("engine/D3-work-lump-sum-once [ENG-05] a lump sum in the split year is credited once: 30,000", () => {
    const lumpSums = [{ amount: 30_000, targetAccount: "401k" as const }];
    const end = (withLumpSum: boolean) =>
      workMonths(
        withLumpSum
          ? { accumulationOverrides: [{ year: 2027, lumpSums }] }
          : {},
      ).allAccountsBalance;
    cents(end(true) - end(false), 30_000);
  });

  // Ann's job ended in 2026, so 2027 is a gap year for the household; a
  // split retirement year still draws for its retired months' spending
  // only (no gap draw): Bo's 100,000 of pay, the draw and tax as above.
  it("engine/D3-work-no-gap-draw [ENG-05] a gap year's split year takes no gap draw: the draw 22,857.14, its tax 2,857.14", () => {
    const y = workMonths({
      currentSalary: 150_000,
      salaryByPerson: { 1: 50_000, 2: 100_000 },
      jobs: planJobs({ 1: { pay: 50_000, end: 2026 } }),
    });
    cents(
      {
        employee: saved(y).employee,
        draw: y.totalTraditionalWithdrawal,
        tax: y.taxCost,
      },
      { employee: 10_000, draw: 22_857.14, tax: 2_857.14 },
      SOLVER_CENT,
    );
  });

  // Money never crosses parent categories: the work months' credits are
  // Portfolio money when their spec pays a Portfolio account. Bo's 401(k)
  // here is Portfolio's and his IRA holds 5,000 of retirement money; no
  // match. The retired share needs 20,000, so the draw is the IRA's 5,000
  // and no more: the 10,000 the six months put in stays in the Portfolio
  // 401(k) (drawing it too would take 15,000).
  it("engine/D3-work-portfolio-credit [ENG-05] the draw never takes a Portfolio spec's work-month credit: 5,000 from the IRA", () => {
    const portfolio401k = withAccountId({
      ...acct("Bo 401k", "401k", 0, 2),
      parentCategory: "Portfolio",
    });
    const y = workMonths(
      {
        contributionSpecs: [
          boSaving({
            parentCategory: "Portfolio",
            account: paysInto(portfolio401k),
          }),
        ],
        employerMatchRateByCategory: match401k(0),
      },
      [acct("Bo IRA", "ira", 5_000, 2), portfolio401k],
    );
    cents(
      { employee: saved(y).employee, draw: y.totalTraditionalWithdrawal },
      { employee: 10_000, draw: 5_000 },
    );
  });
});

describe("answer key: each earner's own work months in a split year (D3)", () => {
  // Two earners retire in 2027: Ann's job ends June 30 (6 work months), Bo's
  // March 31 (3). The year's retired months are the last earner's: July–
  // December, so it spends 40,000 × 6/12 = 20,000. Each is paid their own
  // months: Ann 60,000 × 6/12 + Bo 120,000 × 3/12 = 30,000 + 30,000 =
  // 60,000 (one household share, 6/12 of 180,000, would pay 90,000).
  const twoEarners = (extra: Parameters<typeof household>[1] = {}) =>
    retiredRow(
      years({
        ...WORKING,
        currentSalary: 180_000,
        salaryByPerson: { 1: 60_000, 2: 120_000 },
        retirementYear: 2027,
        decumulationAnnualExpenses: 40_000,
        retirementYearWorkMonths: { 1: 6, 2: 3 },
        ...extra,
      }),
      2027,
    );

  it("engine/D3-two-earners [ENG-05] June and March: the year spends 20,000; Ann is paid 30,000 and Bo 30,000", () => {
    const y = twoEarners();
    cents(
      { spending: y.projectedExpenses, pay: y.workPay?.total ?? 0 },
      { spending: 20_000, pay: 60_000 },
    );
    expect(y.workPay?.byPerson).toEqual({ 1: 30_000, 2: 30_000 });
  });

  // Each is paid Social Security for their own retired months: Ann's 12,000
  // × 6/12 = 6,000 and Bo's 24,000 (claimed at 62) × 9/12 = 18,000, from
  // April: 24,000 (one household share, 6/12, would dock Bo's April–June).
  // Someone with no work months in the year is retired all of it.
  it("engine/D3-two-earners-ss [ENG-05] each earner's Social Security is paid for their own retired months: 6,000 + 18,000", () => {
    const entries = [
      { personId: 1, personName: "Ann", birthYear: 1948, startAge: 70 },
      { personId: 2, personName: "Bo", birthYear: 1961, startAge: 62 },
    ];
    const ss = [12_000, 24_000];
    const socialSecurityEntries = entries.map((e, i) => ({
      ...e,
      annualAmount: ss[i]!,
    }));
    const paid = (y: ReturnType<typeof twoEarners>, personId: number) =>
      y.ssIncomeByPerson?.find((e) => e.personId === personId)?.amount;
    const both = twoEarners({ socialSecurityEntries });
    const annOnly = twoEarners({
      socialSecurityEntries,
      retirementYearWorkMonths: { 1: 6 },
    });
    cents(
      {
        ann: paid(both, 1) ?? Number.NaN,
        bo: paid(both, 2) ?? Number.NaN,
        boRetiredAllYear: paid(annOnly, 2) ?? Number.NaN,
      },
      { ann: 6_000, bo: 18_000, boRetiredAllYear: 24_000 },
    );
  });

  // Months are 0 to 12 and a number; two earners' months need each one's
  // pay (`salaryByPerson`) to pay each their own.
  it("engine/D3-work-months-checked [ENG-05] 13, −1 and NaN months, or two earners with no pay of their own, stop the run", () => {
    const run = (extra: Parameters<typeof household>[1]) => () =>
      years({ ...WORKING, retirementYear: 2027, ...extra });
    for (const months of [13, -1, Number.NaN])
      expect(run({ retirementYearWorkMonths: { 1: months } })).toThrow(
        /work months/,
      );
    expect(run({ retirementYearWorkMonths: { 1: 6, 2: 3 } })).toThrow(
      /work months/,
    );
    expect(run({ retirementYearWorkMonths: { 1: 0 } })).not.toThrow();
    expect(run({ retirementYearWorkMonths: { 1: 12 } })).not.toThrow();
    // Year 0's are inside its 10 months left (as of March 7).
    const year0 = (months: number) => () =>
      years({
        ...WORKING,
        retirementYear: 2026,
        retirementYearWorkMonths: { 1: months },
      });
    expect(year0(11)).toThrow(/work months must each be 0 to 10/);
    expect(year0(10)).not.toThrow();
    // A job's pay and other wages are 0 or more, and it is someone's who has a salary.
    const job = (id: number, pay: number, otherWages = 0) =>
      run({ salaryPersonId: 1, jobs: planJobs({ [id]: { pay, otherWages } }) });
    for (const bad of [-1, Number.NaN, Infinity]) {
      expect(job(1, bad)).toThrow(/must each be 0 or more/);
      expect(job(1, 100_000, bad)).toThrow(/must each be 0 or more/);
    }
    expect(job(1, 0, 5_000)).toThrow(/no pay to hold them/);
    expect(job(3, 100_000)).toThrow(/has no salary/);
    expect(job(1, 100_000)).not.toThrow();
    // Year 0's wages before the plan are an amount, 0 or more, for one of
    // the household's people.
    for (const wages of [-1, Number.NaN, Infinity])
      expect(run({ firstYearWagesBefore: { 1: wages } })).toThrow(
        /wages before the plan/,
      );
    expect(run({ firstYearWagesBefore: { 3: 100 } })).toThrow(
      /isn't among the household's people/,
    );
    expect(run({ firstYearWagesBefore: { 1: 20_000 } })).not.toThrow();
  });
});
