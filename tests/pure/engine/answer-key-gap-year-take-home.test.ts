/**
 * Answer key, a gap year's take-home (decision D7, UD-11): the earner's
 * paycheck net, from the Paycheck page's own calculation at the year's
 * pay, its withholding table grown as the year's return tables are
 * (owner Q-D7-INDEX); the draw's tax stacked on the wages. Worked by
 * hand from the paycheck
 * below, never read from `src/`. Invented household only.
 *
 * MFJ, Ann and Bo born 1966 (60 in 2026: past 59½, under 65). As of
 * 2026-01-01, so year 0 is a whole year. Ann retires before 2026; Bo works
 * to 2035 at 60,000 with 3% raises, paid monthly, with a 200 pre-tax
 * health premium a check (Section 125: out of federal and FICA wages) and
 * no saving. Spending 100,000, 3% inflation. No Social Security.
 *
 * Bo's withholding table (annual, Pub 15-T's form): 0% to 10,000, 10%
 * above, no line 1g adjustment. FICA 6.2% and 1.45%; his pay is under
 * the Additional Medicare threshold.
 *
 * 2026, a check: gross 5,000; federal wages 4,800, × 12 = 57,600; tax
 * (57,600 − 10,000) × 10% = 4,760 a year, 396.666… a check; FICA wages
 * 4,800: Social Security 297.60, Medicare 69.60. Net from the lines to
 * the cent, 5,000 − 200 − 396.67 − 297.60 − 69.60 = 4,036.13; the
 * year 12 × 4,036.13 = 48,433.56. Need 100,000 − 48,433.56 = 51,566.44.
 *
 * 2027, pay 61,800, a check 5,150: federal wages 4,950, × 12 = 59,400; on
 * the table grown 3%, (59,400 − 10,300) × 10% = 4,910, 409.166… a check;
 * Social Security 306.90, Medicare 71.78. Net 5,150 − 200 − 409.17 −
 * 306.90 − 71.78 = 4,162.15; the year 49,945.80. Spending 103,000;
 * need 103,000 − 49,945.80 = 53,054.20.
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
  { threshold: 0, baseWithholding: 0, rate: 0 },
  { threshold: 10_000, baseWithholding: 0, rate: 0.1 },
  { threshold: 100_000, baseWithholding: 9_000, rate: 0.3 },
];

type Couple = {
  birthYear?: number;
  raise?: number | null;
  childBirthYears?: number[] | null;
};

/** Year `year`'s row, the household drawing from `account`. */
function gapYear(
  year: number,
  account: IndividualAccountInput = acct(
    "Bo Brokerage",
    "brokerage",
    1_000_000,
    2,
    "afterTax",
  ),
  byPerson: Record<number, PaycheckInput> = { 2: BO_PAYCHECK },
  /** The paycheck tables' year: 2026's, as the return tables'. */
  taxYear: number | undefined = 2026,
  /** The withholding tables' year when earlier than the limits'. */
  withholdingYear?: number,
  /** Both people's birth year, and the raise typed (null: none). */
  { birthYear = 1966, raise = 0.03, childBirthYears = null }: Couple = {},
) {
  const rates = household([]).decumulationDefaults.distributionTaxRates;
  const input = household(
    [account],
    {
      asOfDate: START,
      currentAge: 2026 - birthYear,
      birthYear,
      perPersonBirthYears: [birthYear, birthYear],
      socialSecurityEntries: people.map((p) => ({ ...p, birthYear })),
      retirementYear: 2036,
      retirementYearByPerson: { 1: 2026, 2: 2036 },
      projectionEndYear: 2036,
      salaryByPerson: { 1: 50_000, 2: 60_000 },
      currentSalary: 110_000,
      salaryGrowthRate: raise,
      annualExpenses: 100_000,
      decumulationAnnualExpenses: 100_000,
      inflationRate: 0.03,
      paychecks: { childBirthYears, taxYear, withholdingYear, byPerson },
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
  const row = calculateProjection(input).projectionByYear.find(
    (r) => r.year === year,
  );
  assert(row?.phase === "accumulation" && row.gapDraw, `${year} is a gap year`);
  return row;
}

/** Year `year`'s gap draw (see `gapYear`). */
const gapDraw = (...args: Parameters<typeof gapYear>) =>
  gapYear(...args).gapDraw!;

describe("answer key: a gap year's take-home is the paycheck's net (decision D7)", () => {
  it("engine/D7-year0 [ENG-15] 2026 brings home 12 checks of 4,036.13: the need is 51,566.44", () => {
    // Withheld a check: 396.67 + 297.60 + 69.60 = 763.87, the year
    // 9,166.44 of tax; the premium's 2,400 is the paycheck's deduction.
    const gap = gapDraw(2026);
    cents(
      {
        need: gap.need,
        taxOnIncome: gap.taxOnIncome,
        paycheckDeductions: gap.paycheckDeductions,
      },
      { need: 51_566.44, taxOnIncome: 9_166.44, paycheckDeductions: 2_400 },
    );
  });

  it("engine/D7-later [ENG-15] 2027 at 61,800 on the grown table: 12 checks of 4,162.15, the need 53,054.20", () => {
    cents({ need: gapDraw(2027).need }, { need: 53_054.2 });
  });

  it("engine/D7-indexed [ENG-15] 2035's withholding grows with the year's tax tables: 12 checks of 5,316.43, the need 66,680.16", () => {
    // Nine years of 3%: g = 1.03^9 = 1.3047732. Pay 60,000g, a check
    // 6,523.87; federal wages 6,323.87 × 12 = 75,886.44; the table's
    // 10,000 grown to 13,047.73, as the return's: tax 6,283.87 a year,
    // 523.66 a check; Social Security 392.08, Medicare 91.70. Net
    // 6,523.87 − 200 − 523.66 − 392.08 − 91.70 = 5,316.43, the year
    // 63,797.16. Spending 100,000g = 130,477.32; need 66,680.16.
    cents({ need: gapDraw(2035).need }, { need: 66_680.16 });
  });

  it("engine/D7-own-year [ENG-15] a 2027 paycheck table grows from 2027, not the return tables' 2026: the need 66,718.08", () => {
    // 1.03^8 = 1.2667701: the 10,000 grown to 12,667.70; tax (75,886.44 −
    // 12,667.70) × 10% / 12 = 526.82 a check; net 5,313.27, the year
    // 63,759.24; need 130,477.32 − 63,759.24 = 66,718.08.
    const account = acct("Bo Brokerage", "brokerage", 1_000_000, 2, "afterTax");
    const gap = gapDraw(2035, account, { 2: BO_PAYCHECK }, 2027);
    cents({ need: gap.need }, { need: 66_718.08 });
  });

  it("engine/D7-table-year [ENG-15] 2027 limits with 2026's withholding tables: the table grows from 2026, the need 66,680.16", () => {
    // 2027's tables aren't stored, so the paycheck reads 2026's: the
    // 10,000 grows 1.03^9 to 13,047.73, as engine/D7-indexed (66,680.16).
    // Bo's pay never reaches the wage base and the table takes no standard
    // deduction, so the limits' year moves nothing here.
    const account = acct("Bo Brokerage", "brokerage", 1_000_000, 2, "afterTax");
    const gap = gapDraw(2035, account, { 2: BO_PAYCHECK }, 2027, 2026);
    cents({ need: gap.need }, { need: 66_680.16 });
  });

  it("engine/D7-stacked [ENG-15] the draw's tax stacks on 60,000 of wages: 62,237.77 drawn, 10,671.33 of tax", () => {
    // Wages 60,000 owe 5,000 alone. A draw D above 40,000 reaches the 30%
    // band: its tax is 9,000 + 0.3 × (D − 40,000) − 5,000. D less its tax
    // is the need: 0.7 × D + 8,000 = 51,566.44, D = 62,237.7714.
    const gap = gapDraw(2026, acct("Bo IRA", "ira", 1_000_000, 2, "preTax"));
    cents(
      { withdrawal: gap.withdrawal, taxCost: gap.taxCost },
      { withdrawal: 62_237.77, taxCost: 10_671.33 },
      0.02,
    );
  });

  it("engine/D7-step3 [ENG-15] Step 3 of 2,400 for one child: the need is 49,166.44, until the child turns 17", () => {
    // 200 a check less withheld: 196.67, net 4,236.13, the year 50,833.56;
    // need 100,000 − 50,833.56 = 49,166.44. Born 2010, the child is 17 at
    // the end of 2027, so that year is engine/D7-later's 53,054.20.
    const need = (year: number, childBirthYears: number[] | null) =>
      gapDraw(
        year,
        undefined,
        { 2: { ...BO_PAYCHECK, w4CreditsPerYear: 2_400 } },
        undefined,
        undefined,
        { childBirthYears },
      ).need;
    cents({ need: need(2026, [2010]) }, { need: 49_166.44 });
    cents({ need: need(2027, [2010]) }, { need: 53_054.2 });
    // Children not entered: the Projection can't tell when they turn 17, so
    // it counts no Step 3.
    cents({ need: need(2026, null) }, { need: 51_566.44 });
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
      undefined,
      undefined,
      { birthYear: 1980, raise },
    );
    const { need, withdrawal } = row.gapDraw!;
    return { need, withdrawal, penalty: yearPenalty(row)?.cost ?? 0 };
  };

  it("engine/raise-locked-blank [ENG-15] no raise typed: pay follows 3% inflation to 61,800, and 74,690.33 is drawn with a 7,469.03 penalty", () => {
    // The need is engine/D7-later's 53,054.20. 41,200 of room: tax
    // 0.3 × D − 8,240. D − tax − 0.1 × D = 0.6 × D + 8,240 = 53,054.20.
    cents(
      locked2027(null),
      { need: 53_054.2, withdrawal: 74_690.33, penalty: 7_469.03 },
      0.02,
    );
  });

  it("engine/raise-locked-zero [ENG-15] 0% typed: pay stays 60,000, and 76,560.73 is drawn with a 7,656.07 penalty", () => {
    // A check: tax (57,600 − 10,300) × 10% / 12 = 394.17; net 5,000 − 200 −
    // 394.17 − 297.60 − 69.60 = 4,038.63, the year 48,463.56; need 103,000 −
    // 48,463.56 = 54,536.44. 43,000 of room: tax 0.3 × D − 8,600.
    // 0.6 × D + 8,600 = 54,536.44.
    cents(
      locked2027(0),
      { need: 54_536.44, withdrawal: 76_560.73, penalty: 7_656.07 },
      0.02,
    );
  });
});

describe("answer key: one spouse already retired, the other's pay below the budget", () => {
  // Ann retired before the plan and has no job in it: nobody stops work while it runs. Bo earns
  // 60,000 with no raise and saves 6%, 3,600, pre-tax: 300 a check. The 2026 table is 0% to 32,200,
  // then 10%. A check: (60,000 − 3,600 − 32,200) × 10% / 12 = 201.67; Social Security 310, Medicare
  // 72.50. Net 5,000 − 300 − 201.67 − 382.50 = 4,115.83, the year 49,389.96. Budget 96,000: short
  // 46,610.04.
  // 2032: the table's 32,200 × 1.03^6 = 38,448.48, tax (56,400 − 38,448.48) × 10% / 12 = 149.60,
  // net 4,167.90, the year 50,014.80. Budget 96,000 × 1.03^6 = 114,629.02: short 64,614.22.
  it("engine/ONE-RETIRED [ENG-15] draws 46,610.04 in 2026 and 64,614.22 in 2032", () => {
    const table = [
      { threshold: 0, baseWithholding: 0, rate: 0 },
      { threshold: 32_200, baseWithholding: 0, rate: 0.1 },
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
          retirementYear: 2033,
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
              allocationPriority: 0,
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
      { y2026: 46_610.04, y2032: 64_614.22 },
    );
  });
});

describe("answer key: saving paid from the bank stops before savings are drawn", () => {
  // Bo's paycheck above brings home 48,433.56 in 2026. From the bank he puts 6,000 a year in a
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
      allocationPriority: 0,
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
          retirementYear: 2036,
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
    // 48,433.56 − 40,000 = 8,433.56 left, over the 8,000.
    cents(bank(40_000), { ira: 6_000, brokerage: 2_000, need: 0 });
  });

  it("engine/BANK-part [ENG-15] pay that covers half: each row saves half, nothing drawn", () => {
    // 48,433.56 − 44,433.56 = 4,000 left of the 8,000.
    cents(bank(44_433.56), { ira: 3_000, brokerage: 1_000, need: 0 });
  });

  it("engine/BANK-none [ENG-15] pay under the budget: none saved, and the draw is spending alone", () => {
    // 100,000 − 48,433.56 = 51,566.44; the 8,000 isn't in it.
    cents(bank(100_000), { ira: 0, brokerage: 0, need: 51_566.44 });
  });

  it("engine/BANK-payroll [ENG-15] retirement saving taken from the paycheck goes on", () => {
    // The IRA's 6,000 stays: 51,566.44 + 6,000.
    cents(bank(100_000, {}), { ira: 6_000, brokerage: 0, need: 57_566.44 });
  });
});

describe("answer key: a cut gap year 0's paychecks save what the cut slots hold", () => {
  // As of July 10, year 0 has 6 months left (proRate 0.5). Bo is paid on the
  // 5th, so July's check is paid: 5 of 12 checks are left. He saves 12,000 a
  // year pre-tax into a Portfolio 401(k), 1,000 a check: the plan's checks
  // hold 5,000, and the part's cut is 12,000 × 0.5 − 5,000 = 1,000. Bo's
  // paycheck as above, no health premium. Spending 42,110 × 0.5 = 21,055.
  // Sized first: the checks save (5,000 + 1,000) ÷ 0.5 = 12,000 a year;
  // federal wages 48,000, tax (48,000 − 10,000) × 10% / 12 = 316.67 a
  // check; net 5,000 − 1,000 − 316.67 − 310 − 72.50 = 3,300.83, take-home
  // 4,300.83 a check, 51,609.96 a year, 25,804.98 in the plan. Need 21,055 −
  // (25,804.98 − 5,000) = 250.02, so the Portfolio saving keeps
  // (5,000 − 250.02) ÷ 5,000 = 0.949996 of itself: 4,749.98 held, cut
  // 949.996. The checks then save (4,749.98 + 949.996) ÷ 0.5 = 11,399.952,
  // 950.00 a check: tax (48,600.05 − 10,000) × 10% / 12 = 321.67; take-home
  // 5,000 − 321.67 − 382.50 = 4,295.83, the year 51,549.96, 25,774.98 in
  // the plan. Need 21,055 − (25,774.98 − 4,749.98) = 30.00, under the $50
  // floor: no draw.
  it("engine/D7-cut-saving [ENG-15] the year holds 4,749.98 of the 5,000 and draws nothing", () => {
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
        retirementYear: 2036,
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
            allocationPriority: 0,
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
    cents({ saved }, { saved: 4_749.98 });
  });
});
