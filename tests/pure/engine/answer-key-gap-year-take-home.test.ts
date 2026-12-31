/**
 * Answer key, a gap year's take-home (decision 29): the earner's pay less
 * the income tax the year's return owes on it (IRC § 1), Social Security
 * and Medicare (§ 3101) and the paycheck's deductions; the draw's tax
 * stacked on the same wages. What the W-4 withholds counts nowhere.
 * Worked by hand from the paycheck below, never read from `src/`.
 * Invented household only.
 *
 * MFJ, Ann and Bo born 1966 (60 in 2026: past 59½, under 65). As of
 * 2026-01-01, so year 0 is a whole year. Ann retires before 2026; Bo works
 * to 2035 at 60,000 with 3% raises, paid monthly, with a 200 pre-tax
 * health premium a check (Section 125: out of federal and FICA wages) and
 * no saving. Spending 100,000, 3% inflation. No Social Security.
 *
 * The return's table: 0% to 10,000, 10% above. FICA 6.2% and 1.45%; his
 * pay is under the Additional Medicare threshold.
 *
 * 2026: federal wages 60,000 − 2,400 = 57,600; tax (57,600 − 10,000) ×
 * 10% = 4,760. A check's FICA wages 4,800: Social Security 297.60,
 * Medicare 69.60, the year 12 × 367.20 = 4,406.40. Home: 60,000 − 2,400
 * − 4,760 − 4,406.40 = 48,433.60. Need 100,000 − 48,433.60 = 51,566.40.
 *
 * 2027, pay 61,800: federal wages 59,400; on the table grown 3%,
 * (59,400 − 10,300) × 10% = 4,910. A check: Social Security 306.90,
 * Medicare 71.78, the year 4,544.16. Home: 61,800 − 2,400 − 4,910 −
 * 4,544.16 = 49,945.84. Spending 103,000; need 53,054.16.
 */
import { assert, describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { cents } from "../../fixtures/answer-key";
import { calculateProjection } from "@/lib/pure/engine";
import { yearPenalty } from "@/lib/pure/accounts/early-withdrawal-penalty";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import { acct, household } from "../fixtures/two-person-household";
import { paysInto } from "../fixtures/engine-fixtures";
import { withAccountId } from "../fixtures/engine-input";
import { noteTexts } from "../../helpers/note-texts";
import { calendarFrom } from "../../helpers/pay-calendar";

const START = payCalendarDayOf("2026-01-01");

/** Bo's paycheck, as the Paycheck page builds it. */
const BO_PAYCHECK: PaycheckInput = {
  annualSalary: 60_000,
  payPeriod: "monthly",
  payWeek: "na",
  payCalendar: calendarFrom("2026-01-30"),
  supplementalTaxRate: 0.22,
  supplementalMandatory: { rate: 0.37, threshold: 1_000_000 },
  w4CreditsPerYear: 0,
  additionalFedWithholding: 0,
  contributionAccounts: [],
  deductions: [
    { name: "Health", amount: 200, taxTreatment: "pre_tax", ficaExempt: true },
  ],
  earnings: [],
  taxBrackets: {
    filingStatus: "MFJ",
    w4Checkbox: false,
    brackets: [
      { min: 0, max: 10_000, rate: 0 },
      { min: 10_000, max: null, rate: 0.1 },
    ],
    standardDeduction: 0,
    w4Adjustment: 0,
    socialSecurityWageBase: 184_500,
    socialSecurityRate: 0.062,
    medicareRate: 0.0145,
    medicareAdditionalRate: 0.009,
    medicareAdditionalThreshold: 200_000,
  },
  limits: {},
  bonusPercent: 0,
  bonusMultiplier: 1,
  bonusOverride: null,
  monthsInBonusYear: 12,
  bonusMonth: null,
  bonusDayOfMonth: null,
  asOfDate: START,
};

const people = [1, 2].map((personId) => ({
  personId,
  personName: personId === 1 ? "Ann" : "Bo",
  birthYear: 1966,
  startAge: 70,
  annualAmount: 0,
}));

/** The household's return table: 10% from 10,000, 30% from 100,000, no
 *  standard deduction. */
const returnTable = [
  { threshold: 0, baseTax: 0, rate: 0 },
  { threshold: 10_000, baseTax: 0, rate: 0.1 },
  { threshold: 100_000, baseTax: 9_000, rate: 0.3 },
];

type Couple = {
  birthYear?: number;
  raise?: number | null;
  childBirthYears?: number[] | null;
};

/** The household's plan, drawing from `account`. */
function planOf(
  account: IndividualAccountInput = acct(
    "Bo Brokerage",
    "brokerage",
    1_000_000,
    2,
    "afterTax",
  ),
  byPerson: Record<number, PaycheckInput> = { 2: BO_PAYCHECK },
  /** Both people's birth year, the raise typed (null: none) and the children's birth years. */
  { birthYear = 1966, raise = 0.03, childBirthYears = null }: Couple = {},
) {
  const base = household([]);
  const rates = base.decumulationDefaults.distributionTaxRates;
  return household(
    [account],
    {
      asOfDate: START,
      currentAge: 2026 - birthYear,
      birthYear,
      perPersonBirthYears: [birthYear, birthYear],
      socialSecurityEntries: people.map((p) => ({ ...p, birthYear })),
      withdrawalsStartYear: 2036,
      retirementYearByPerson: { 1: 2026, 2: 2036 },
      projectionEndYear: 2036,
      salaryByPerson: { 1: 50_000, 2: 60_000 },
      currentSalary: 110_000,
      salaryGrowthRate: raise,
      annualExpenses: 100_000,
      decumulationAnnualExpenses: 100_000,
      inflationRate: 0.03,
      paychecks: { childBirthYears, taxYear: 2026, byPerson },
      // The child tax credit's 2026 terms (IRC 24(b), (h); Rev. Proc. 2025-32 § 4.05).
      irsLimitCaps: {
        ...base.irsLimitCaps,
        filingStatus: "MFJ",
        limits: {
          ...base.irsLimitCaps.limits,
          child_tax_credit_per_child: 2_200,
          child_tax_credit_phaseout_start_mfj: 400_000,
          child_tax_credit_phaseout_per_1000: 50,
        },
      },
    },
    {
      distributionTaxRates: {
        ...rates,
        taxBrackets: returnTable,
        standardDeduction: undefined,
        // Tax tables of 2026, grown with inflation from there.
        taxDataYear: 2026,
      },
    },
  );
}

/** Year `year`'s row (see `planOf`). */
function gapYear(year: number, ...args: Parameters<typeof planOf>) {
  const row = calculateProjection(planOf(...args)).projectionByYear.find(
    (r) => r.year === year,
  );
  assert(row?.phase === "accumulation" && row.gapDraw, `${year} is a gap year`);
  return row;
}

/** Year `year`'s gap draw (see `gapYear`). */
const gapDraw = (...args: Parameters<typeof gapYear>) =>
  gapYear(...args).gapDraw!;

describe("answer key: a gap year's pay less the year's tax (decision 29)", () => {
  it("engine/D7-year0 [ENG-15] 2026 brings home 48,433.60: the need is 51,566.40", () => {
    // Income tax 4,760 and payroll tax 4,406.40: 9,166.40 of tax; the
    // premium's 2,400 is the paycheck's deduction.
    const gap = gapDraw(2026);
    cents(
      {
        need: gap.need,
        taxOnIncome: gap.taxOnIncome,
        paycheckDeductions: gap.paycheckDeductions,
      },
      { need: 51_566.4, taxOnIncome: 9_166.4, paycheckDeductions: 2_400 },
    );
  });

  it("engine/D7-later [ENG-15] 2027 at 61,800 on the grown table: home 49,945.84, the need 53,054.16", () => {
    cents({ need: gapDraw(2027).need }, { need: 53_054.16 });
  });

  it("engine/D7-indexed [ENG-15] 2035's tax is on the year's grown table: home 63,797.21, the need 66,680.10", () => {
    // Nine years of 3%: g = 1.03^9 = 1.3047732. Pay 60,000g = 78,286.39,
    // 12 checks of 6,523.87 = 78,286.44; federal wages 78,286.39 − 2,400 =
    // 75,886.39; the table's 10,000 grown to 13,047.732: tax 6,283.866. A
    // check: Social Security 392.08, Medicare 91.70, the year 5,805.36.
    // Home: 78,286.44 − 2,400 − 6,283.866 − 5,805.36 = 63,797.214. Spending
    // 100,000g = 130,477.318; need 66,680.10.
    cents({ need: gapDraw(2035).need }, { need: 66_680.1 });
  });

  it("engine/D29-w4 [ENG-15] the W-4 moves nothing: two jobs ticked, extra withheld and Step 3 claimed, the need is still 51,566.40", () => {
    const { taxBrackets } = BO_PAYCHECK;
    const withheldMore = {
      ...BO_PAYCHECK,
      additionalFedWithholding: 100,
      w4CreditsPerYear: 500,
      // The two-jobs table: its brackets start at half the income.
      taxBrackets: {
        ...taxBrackets,
        w4Checkbox: true,
        brackets: [
          { min: 0, max: 5_000, rate: 0 },
          { min: 5_000, max: null, rate: 0.1 },
        ],
      },
    };
    const gap = gapDraw(2026, undefined, { 2: withheldMore });
    cents({ need: gap.need }, { need: 51_566.4 });
  });

  it("engine/D29-premium [ENG-15] a pre-tax premium lowers the year's tax: 2,400 of it costs 1,976.40 of take-home", () => {
    // IRC 125: it leaves federal wages, 10% × 2,400 = 240, and payroll
    // wages, 7.65% × 2,400 = 183.60. 2,400 − 423.60 = 1,976.40. With none:
    // 60,000 − 5,000 of tax − 4,590 = 50,410 home, the need 49,590.
    const without = { ...BO_PAYCHECK, deductions: [] };
    const none = gapDraw(2026, undefined, { 2: without }).need;
    cents(
      { none, costs: gapDraw(2026).need - none },
      { none: 49_590, costs: 1_976.4 },
    );
  });

  it("engine/D29-bonus [ENG-15] a bonus owes the year's rate, not the 22% withheld: the need is 49,590.08", () => {
    // The Salary Profile's 60,000 is 54,545.45 of salary and its 10% bonus,
    // so the paycheck reads 54,545.45 + 5,454.55 = 60,000 of pay, taxed as
    // engine/D7-year0's. With no premium: tax 5,000. A check of 4,545.45:
    // Social Security 281.82, Medicare 65.91, the year 4,172.76; the bonus
    // check's 338.18 + 79.09 = 417.27. Home: 54,545.40 + 5,454.55 − 5,000 −
    // 4,590.03 = 50,409.92; need 49,590.08.
    const paid = {
      ...BO_PAYCHECK,
      annualSalary: 54_545.45,
      bonusPercent: 0.1,
      deductions: [],
    };
    const gap = gapDraw(2026, undefined, { 2: paid });
    cents({ need: gap.need }, { need: 49_590.08 }, 0.02);
  });

  it("engine/D7-stacked [ENG-15] the draw's tax stacks on 57,600 of wages: 61,552.00 drawn, 9,985.60 of tax", () => {
    // Wages 57,600 owe 4,760 alone. A draw D above 42,400 reaches the 30%
    // band: its tax is 9,000 + 0.3 × (D − 42,400) − 4,760. D less its tax
    // is the need: 0.7 × D + 8,480 = 51,566.40, D = 61,552.00.
    const gap = gapDraw(2026, acct("Bo IRA", "ira", 1_000_000, 2, "preTax"));
    cents(
      { withdrawal: gap.withdrawal, taxCost: gap.taxCost },
      { withdrawal: 61_552, taxCost: 9_985.6 },
      0.02,
    );
  });

  it("engine/D7-step3 [ENG-15] one child's 2,200 credit comes off the year's tax: the need is 49,366.40, until the child turns 17", () => {
    // Tax 4,760 − 2,200 = 2,560. Born 2010, the child is 17 at the end of
    // 2027, so that year is engine/D7-later's 53,054.16.
    const need = (year: number, childBirthYears: number[] | null) =>
      gapDraw(year, undefined, undefined, { childBirthYears }).need;
    cents({ need: need(2026, [2010]) }, { need: 49_366.4 });
    cents({ need: need(2027, [2010]) }, { need: 53_054.16 });
    // Three children's 6,600 is more than the 4,760 owed: none is paid back.
    cents({ need: need(2026, [2012, 2014, 2016]) }, { need: 46_806.4 });
    // Children not entered: no credit.
    cents({ need: need(2026, null) }, { need: 51_566.4 });
  });

  it("engine/D7-absent [ENG-15] Bo paid with no paycheck brings home $0, named: the need is the whole 100,000", () => {
    const row = gapYear(2026, undefined, {});
    cents({ need: row.gapDraw!.need }, { need: 100_000 });
    // The warning names whose pay it is.
    const named = noteTexts(row.warnings).filter((w) =>
      w.includes("Bo's pay has no"),
    );
    expect(named.length).toBeGreaterThan(0);
  });
});

describe("answer key: working years file this year's return, retirement years the plan's", () => {
  // The plan's own return: 20% of everything over a 10,000 deduction, filed Single. Bo's working
  // years file the couple's (`planOf`'s table and limits, MFJ).
  const joint = planOf(acct("Bo IRA", "ira", 3_000_000, 2, "preTax"));
  const jointRates = joint.decumulationDefaults.distributionTaxRates;
  const plan = {
    ...joint,
    filingStatus: "Single" as const,
    irsLimitCaps: { ...joint.irsLimitCaps, filingStatus: "Single" },
    decumulationDefaults: {
      ...joint.decumulationDefaults,
      distributionTaxRates: {
        ...jointRates,
        taxBrackets: [{ threshold: 0, baseTax: 0, rate: 0.2 }],
        standardDeduction: 10_000,
        additionalStdDeduction65PerSenior: 0,
      },
    },
  };
  const workingYearReturn = {
    filingStatus: "MFJ" as const,
    taxTables: jointRates,
  };
  const rows = (input: Parameters<typeof calculateProjection>[0]) =>
    calculateProjection(input).projectionByYear;

  it("engine/D29-status-working [ENG-15] 2026's pay and draw are taxed on the couple's table: need 51,566.40, 61,552.00 drawn", () => {
    // engine/D7-year0's need and engine/D7-stacked's draw. On the plan's own table the pay alone
    // would owe (57,600 − 10,000) × 20% = 9,520.
    const row = rows({ ...plan, workingYearReturn })[0];
    assert(row?.phase === "accumulation" && row.gapDraw);
    const { need, withdrawal, taxCost } = row.gapDraw;
    cents(
      { need, withdrawal, taxCost },
      { need: 51_566.4, withdrawal: 61_552, taxCost: 9_985.6 },
      0.02,
    );
  });

  it("engine/D29-status-switch [ENG-15] 2035, the last working year, is the couple's; 2036, the retirement year, is the plan's", () => {
    const run = rows({ ...plan, workingYearReturn });
    const last = run.find((r) => r.year === 2035);
    assert(last?.phase === "accumulation" && last.gapDraw);
    // engine/D7-indexed's need.
    cents({ need: last.gapDraw.need }, { need: 66_680.1 });
    // g = 1.03^10 = 1.3439164: spending 134,391.64, the deduction 13,439.16. A draw D pays
    // 20% × (D − 13,439.16): 0.8 × D = 131,703.81, D = 164,629.76, its tax 30,238.12.
    const first = run.find((r) => r.year === 2036);
    assert(first?.phase === "decumulation");
    cents(
      { drawn: first.totalWithdrawal, tax: first.taxCost },
      { drawn: 164_629.76, tax: 30_238.12 },
      0.05,
    );
  });

  it("engine/D29-status-credit [ENG-15] the working years' limits are the couple's too: a child's 2,200 credit is whole on the couple's income line", () => {
    // engine/D7-step3's need. The Single line is lowered to 40,000 here, under the 57,600 of
    // wages: read on it, the credit loses 18 × 50 = 900 (IRC 24(b)) and the need is 50,266.40.
    const input = {
      ...plan,
      paychecks: { ...plan.paychecks!, childBirthYears: [2010] },
      irsLimitCaps: {
        ...plan.irsLimitCaps,
        limits: {
          ...plan.irsLimitCaps.limits,
          child_tax_credit_phaseout_start_other: 40_000,
        },
      },
      workingYearReturn,
    };
    const row = rows(input)[0];
    assert(row?.phase === "accumulation" && row.gapDraw);
    cents({ need: row.gapDraw.need }, { need: 49_366.4 });
  });

  it("the plan's own return typed as the working years' moves nothing", () => {
    const same = { ...joint, filingStatus: "MFJ" as const };
    expect(rows({ ...same, workingYearReturn })).toEqual(rows(same));
  });

  it("a household already retired never reads the working years' return", () => {
    const retired = {
      ...plan,
      withdrawalsStartYear: 2026,
      retirementYearByPerson: { 1: 2026, 2: 2026 },
    };
    expect(rows({ ...retired, workingYearReturn })).toEqual(rows(retired));
  });
});

describe("answer key: a gap year paid from locked money, by the raise typed", () => {
  // The couple born 1980, 47 in 2027, with only Bo's Traditional IRA: every
  // dollar drawn is locked, and bears 10% (IRC § 72(t)(1)). In 2027 the 30%
  // band starts at 103,000. A draw D reaching it pays, on wages W,
  // (103,000 − W) × 10% + (D − (103,000 − W)) × 30%, and D × 10% more.
  const locked2027 = (raise: number | null) => {
    const row = gapYear(
      2027,
      acct("Bo IRA", "ira", 1_000_000, 2, "preTax"),
      undefined,
      { birthYear: 1980, raise },
    );
    const { need, withdrawal } = row.gapDraw!;
    return { need, withdrawal, penalty: yearPenalty(row)?.cost ?? 0 };
  };

  it("engine/raise-locked-blank [ENG-15] no raise typed: pay follows 3% inflation to 61,800, and 73,890.27 is drawn with a 7,389.03 penalty", () => {
    // The need is engine/D7-later's 53,054.16. Wages 59,400 leave 43,600 of
    // room: tax 0.3 × D − 8,720. D − tax − 0.1 × D = 0.6 × D + 8,720.
    cents(
      locked2027(null),
      { need: 53_054.16, withdrawal: 73_890.27, penalty: 7_389.03 },
      0.02,
    );
  });

  it("engine/raise-locked-zero [ENG-15] 0% typed: pay stays 60,000, and 75,760.67 is drawn with a 7,576.07 penalty", () => {
    // Tax (57,600 − 10,300) × 10% = 4,730. Home: 60,000 − 2,400 − 4,730 −
    // 4,406.40 = 48,463.60; need 103,000 − 48,463.60 = 54,536.40. 45,400 of
    // room: tax 0.3 × D − 9,080. 0.6 × D + 9,080 = 54,536.40.
    cents(
      locked2027(0),
      { need: 54_536.4, withdrawal: 75_760.67, penalty: 7_576.07 },
      0.02,
    );
  });
});

describe("answer key: one spouse already retired, the other's pay below the budget", () => {
  // Ann retired before the plan and has no job in it: nobody stops work while it runs. Bo earns
  // 60,000 with no raise and saves 6%, 3,600, pre-tax. The 2026 table is 0% to 32,200, then 10%: tax
  // (60,000 − 3,600 − 32,200) × 10% = 2,420. Social Security 3,720, Medicare 870. Home after saving:
  // 60,000 − 3,600 − 2,420 − 4,590 = 49,390. Budget 96,000: short 46,610.
  // 2032: the table's 32,200 × 1.03^6 = 38,448.48, tax (56,400 − 38,448.48) × 10% = 1,795.15, home
  // 50,014.85. Budget 96,000 × 1.03^6 = 114,629.02: short 64,614.17.
  it("engine/ONE-RETIRED [ENG-15] draws 46,610 in 2026 and 64,614.17 in 2032", () => {
    const table = [
      { threshold: 0, baseTax: 0, rate: 0 },
      { threshold: 32_200, baseTax: 0, rate: 0.1 },
    ];
    const bo401k = withAccountId(acct("Bo 401k", "401k", 0, 2));
    const rates = household([]).decumulationDefaults.distributionTaxRates;
    const rows = calculateProjection(
      household(
        [acct("Bo Brokerage", "brokerage", 1_000_000, 2, "afterTax"), bo401k],
        {
          asOfDate: START,
          currentAge: 60,
          birthYear: 1966,
          perPersonBirthYears: [1966, 1966],
          socialSecurityEntries: people,
          withdrawalsStartYear: 2033,
          retirementYearByPerson: { 2: 2033 },
          projectionEndYear: 2061,
          salaryByPerson: { 2: 60_000 },
          currentSalary: 60_000,
          salaryGrowthRate: 0,
          annualExpenses: 96_000,
          decumulationAnnualExpenses: 96_000,
          inflationRate: 0.03,
          paychecks: {
            childBirthYears: null,
            taxYear: 2026,
            byPerson: {
              2: {
                ...BO_PAYCHECK,
                deductions: [],
                contributionAccounts: [
                  {
                    name: "Bo 401k",
                    annualContribution: 3_600,
                    perPeriodContribution: 300,
                    rateOfGross: 0.06,
                    taxTreatment: "pre_tax",
                    isPayrollDeducted: true,
                    fromBonus: false,
                    group: "retirement",
                    employerMatch: 0,
                    employerMatchOnBonus: 0,
                    employerMatchTaxTreatment: "pre_tax",
                    ficaExemptAnnualCap: null,
                  },
                ],
                taxBrackets: {
                  ...BO_PAYCHECK.taxBrackets,
                  brackets: [
                    { min: 0, max: 32_200, rate: 0 },
                    { min: 32_200, max: null, rate: 0.1 },
                  ],
                },
              },
            },
          },
          contributionSpecs: [
            {
              category: "401k",
              name: "Bo 401k",
              method: "percent_of_salary",
              value: 0.06,
              salaryFraction: 1,
              personPayShare: 1,
              baseAnnual: 3_600,
              taxTreatment: "pre_tax",
              personId: 2,
              ownerName: "Bo",
              contributionAccountId: 1,
              account: paysInto(bo401k),
            },
          ],
        },
        {
          distributionTaxRates: {
            ...rates,
            taxBrackets: table,
            standardDeduction: undefined,
            taxDataYear: 2026,
          },
        },
      ),
    ).projectionByYear;
    const needIn = (year: number) => {
      const row = rows.find((r) => r.year === year);
      assert(row?.phase === "accumulation" && row.gapDraw, `${year} draws`);
      expect(row.savingStopped).toBeUndefined();
      return row.gapDraw.need;
    };
    cents(
      { y2026: needIn(2026), y2032: needIn(2032) },
      { y2026: 46_610, y2032: 64_614.17 },
    );
  });
});

describe("answer key: saving paid from the bank stops before savings are drawn", () => {
  // Bo's paycheck above brings home 48,433.60 in 2026. From the bank he puts 6,000 a year in a
  // Roth IRA and 2,000 in a Portfolio brokerage, after tax, so neither moves his paycheck.
  const bank = (
    annualExpenses: number,
    /** The IRA row's own fields: paid from the bank unless they say otherwise. */
    ira: { outsidePayroll?: true } = { outsidePayroll: true },
  ) => {
    const roth = withAccountId(acct("Bo Roth IRA", "ira", 0, 2, "taxFree"));
    const portfolio = withAccountId({
      ...acct("Bo Portfolio", "brokerage", 0, 2, "afterTax"),
      parentCategory: "Portfolio",
    });
    const spec = {
      method: "fixed_annual" as const,
      salaryFraction: 0,
      personId: 2,
      ownerName: "Bo",
      contributionScaling: "fixed_amount" as const,
    };
    const rates = household([]).decumulationDefaults.distributionTaxRates;
    const row = calculateProjection(
      household(
        [
          acct("Bo Brokerage", "brokerage", 1_000_000, 2, "afterTax"),
          roth,
          portfolio,
        ],
        {
          asOfDate: START,
          currentAge: 60,
          birthYear: 1966,
          perPersonBirthYears: [1966, 1966],
          socialSecurityEntries: people,
          withdrawalsStartYear: 2036,
          retirementYearByPerson: { 1: 2026, 2: 2036 },
          projectionEndYear: 2036,
          salaryByPerson: { 1: 50_000, 2: 60_000 },
          currentSalary: 110_000,
          annualExpenses,
          decumulationAnnualExpenses: annualExpenses,
          paychecks: {
            childBirthYears: null,
            taxYear: 2026,
            byPerson: { 2: BO_PAYCHECK },
          },
          contributionSpecs: [
            {
              ...spec,
              ...ira,
              category: "ira",
              name: "Bo Roth IRA",
              value: 6_000,
              baseAnnual: 6_000,
              taxTreatment: "tax_free",
              parentCategory: "Retirement",
              contributionAccountId: 1,
              account: paysInto(roth),
            },
            {
              ...spec,
              outsidePayroll: true,
              category: "brokerage",
              name: "Bo Portfolio",
              value: 2_000,
              baseAnnual: 2_000,
              taxTreatment: "after_tax",
              parentCategory: "Portfolio",
              contributionAccountId: 2,
              account: paysInto(portfolio),
            },
          ],
        },
        {
          distributionTaxRates: {
            ...rates,
            taxBrackets: returnTable,
            standardDeduction: undefined,
            taxDataYear: 2026,
          },
        },
      ),
    ).projectionByYear.find((r) => r.year === 2026);
    assert(row?.phase === "accumulation", "2026 is a working year");
    const saved = (category: string) =>
      row.slots.find((s) => s.category === category)?.employeeContrib ?? 0;
    return {
      ira: saved("ira"),
      brokerage: saved("brokerage"),
      need: row.gapDraw?.need ?? 0,
    };
  };

  it("engine/BANK-covered [ENG-15] pay that covers it all: all 8,000 saved, nothing drawn", () => {
    // 48,433.60 − 40,000 = 8,433.60 left, over the 8,000.
    cents(bank(40_000), { ira: 6_000, brokerage: 2_000, need: 0 });
  });

  it("engine/BANK-part [ENG-15] pay that covers half: each row saves half, nothing drawn", () => {
    // 48,433.60 − 44,433.60 = 4,000 left of the 8,000.
    cents(bank(44_433.6), { ira: 3_000, brokerage: 1_000, need: 0 });
  });

  it("engine/BANK-none [ENG-15] pay under the budget: none saved, and the draw is spending alone", () => {
    // 100,000 − 48,433.60 = 51,566.40; the 8,000 isn't in it.
    cents(bank(100_000), { ira: 0, brokerage: 0, need: 51_566.4 });
  });

  it("engine/BANK-payroll [ENG-15] retirement saving taken from the paycheck goes on", () => {
    // The IRA's 6,000 stays: 51,566.40 + 6,000.
    cents(bank(100_000, {}), { ira: 6_000, brokerage: 0, need: 57_566.4 });
  });
});

describe("answer key: a cut gap year 0's paychecks save what the cut slots hold", () => {
  // As of July 10, year 0 has 6 months left (proRate 0.5). Bo is paid on the
  // 5th, so July's check is paid: 5 of 12 checks are left. He saves 12,000 a
  // year pre-tax into a Portfolio 401(k), 1,000 a check: the plan's checks
  // hold 5,000, and the part's cut is 12,000 × 0.5 − 5,000 = 1,000. Bo's
  // paycheck as above, no health premium. Spending 42,110 × 0.5 = 21,055.
  // Sized first: the checks save (5,000 + 1,000) ÷ 0.5 = 12,000 a year;
  // federal wages 48,000, the year's tax (48,000 − 10,000) × 10% = 3,800,
  // half of it the plan's: 1,900. Payroll tax 382.50 a check, 2,295 in the
  // plan. Home before saving 30,000 − 1,900 − 2,295 = 25,805. Need 21,055 −
  // (25,805 − 5,000) = 250, so the Portfolio saving keeps (5,000 − 250) ÷
  // 5,000 = 0.95 of itself: 4,750 held, cut 950. The checks then save
  // (4,750 + 950) ÷ 0.5 = 11,400: tax (48,600 − 10,000) × 10% ÷ 2 = 1,930,
  // home 25,775. Need 21,055 − (25,775 − 4,750) = 30, under the $50 floor:
  // no draw.
  it("engine/D7-cut-saving [ENG-15] the year holds 4,750 of the 5,000 and draws nothing", () => {
    const portfolio401k = {
      ...acct("Bo Portfolio 401k", "401k", 0, 2),
      parentCategory: "Portfolio",
    };
    const rates = household([]).decumulationDefaults.distributionTaxRates;
    const input = household(
      [acct("Bo Brokerage", "brokerage", 1_000_000, 2, "afterTax")],
      {
        asOfDate: new Date(2026, 6, 10),
        currentAge: 60,
        birthYear: 1966,
        perPersonBirthYears: [1966, 1966],
        socialSecurityEntries: people,
        withdrawalsStartYear: 2036,
        retirementYearByPerson: { 1: 2026, 2: 2036 },
        projectionEndYear: 2030,
        salaryByPerson: { 1: 50_000, 2: 60_000 },
        currentSalary: 110_000,
        annualExpenses: 42_110,
        decumulationAnnualExpenses: 42_110,
        paychecks: {
          childBirthYears: null,
          taxYear: 2026,
          byPerson: {
            2: {
              ...BO_PAYCHECK,
              deductions: [],
              payCalendar: calendarFrom("2026-01-05"),
            },
          },
        },
        contributionSpecs: [
          {
            category: "401k",
            name: "Bo Portfolio 401k",
            method: "fixed_annual",
            value: 12_000,
            salaryFraction: 0,
            baseAnnual: 12_000,
            taxTreatment: "pre_tax",
            personId: 2,
            ownerName: "Bo",
            parentCategory: "Portfolio",
            contributionScaling: "fixed_amount",
            // The checks left, as the payload gives them: 12,000 less 7 checks paid.
            partYear: {
              2026: { share: 5 / 12, paid: 7 / 12, left: 5_000 },
            },
            contributionAccountId: 1,
            account: paysInto(withAccountId(portfolio401k)),
          },
        ],
      },
      {
        distributionTaxRates: {
          ...rates,
          taxBrackets: returnTable,
          standardDeduction: undefined,
          taxDataYear: 2026,
        },
      },
    );
    const row = calculateProjection(input).projectionByYear.find(
      (r) => r.year === 2026,
    );
    assert(row?.phase === "accumulation", "2026 is a working year");
    expect(row.gapDraw).toBeUndefined();
    const saved = row.slots.reduce((sum, s) => sum + s.employeeContrib, 0);
    cents({ saved }, { saved: 4_750 });
  });
});
