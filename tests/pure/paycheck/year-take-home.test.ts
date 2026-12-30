/** A year of one paycheck at a year's pay, before income tax (worked by hand). */
import { describe, expect, it } from "vitest";
import { payCalendarDayOf } from "@/lib/utils/date";
import { calendarFrom } from "../../helpers/pay-calendar";
import {
  paycheckAtPay,
  yearBeforeIncomeTax,
} from "@/lib/pure/paycheck/year-take-home";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";

/** 60,000 a year, monthly; Social Security 6.2% to 184,500 and Medicare 1.45%. */
const paycheck = (over: Partial<PaycheckInput> = {}): PaycheckInput => ({
  annualSalary: 60_000,
  payPeriod: "monthly",
  payWeek: "na",
  payCalendar: calendarFrom("2026-01-30"),
  supplementalTaxRate: 0.22,
  supplementalMandatory: { rate: 0.37, threshold: 1_000_000 },
  w4CreditsPerYear: 0,
  additionalFedWithholding: 0,
  contributionAccounts: [],
  deductions: [],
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
  asOfDate: payCalendarDayOf("2026-01-01"),
  ...over,
});

describe("a year of a paycheck before income tax", () => {
  it("is the year's pay less payroll tax: 60,000 − 4,590", () => {
    // A check: Social Security 310, Medicare 72.50; 12 × 382.50 = 4,590.
    expect(yearBeforeIncomeTax(paycheck())).toEqual({
      beforeIncomeTax: 55_410,
      payrollTax: 4_590,
      deductions: 0,
      preTaxDeductions: 0,
    });
  });

  it("takes off its deductions and names the pre-tax ones", () => {
    // A 200 health premium out of payroll wages, and 50 after tax. A check: 4,800 of payroll wages,
    // 297.60 + 69.60; the year 4,406.40. 60,000 − 4,406.40 − 3,000 = 52,593.60.
    const deductions = [
      {
        name: "Health",
        amount: 200,
        taxTreatment: "pre_tax" as const,
        ficaExempt: true,
      },
      {
        name: "Parking",
        amount: 50,
        taxTreatment: "after_tax" as const,
        ficaExempt: false,
      },
    ];
    expect(yearBeforeIncomeTax(paycheck({ deductions }))).toEqual({
      beforeIncomeTax: 52_593.6,
      payrollTax: 4_406.4,
      deductions: 3_000,
      preTaxDeductions: 2_400,
    });
  });

  it("grows its other pay with its pay: 100 a check at 1.5 × pay is 150", () => {
    // 90,000 and 1,800 of a taxable cash stipend: a check of 7,650 pays 474.30 + 110.93 (110.925),
    // the year 7,022.76. 91,800 − 7,022.76 = 84,777.24.
    const stipend = {
      name: "Stipend",
      amount: 100,
      isCash: true,
      federalTaxable: true,
      ficaTaxable: true,
    };
    const atPay = paycheckAtPay(paycheck({ earnings: [stipend] }), 1.5, 0, 1);
    expect(atPay.earnings).toEqual([{ ...stipend, amount: 150 }]);
    const { beforeIncomeTax, deductions } = yearBeforeIncomeTax(atPay);
    expect(beforeIncomeTax).toBeCloseTo(84_777.24, 2);
    expect(deductions).toBe(-1_800);
  });

  it("saves the year's HSA money, out of payroll wages, in place of its own rows", () => {
    // 1,200 a year, 100 a check: 4,900 of payroll wages pay 303.80 + 71.05, the year 4,498.20.
    // What it saves is the caller's to take: 60,000 − 4,498.20 = 55,501.80.
    const own = paycheckAtPay(paycheck(), 1, 6_000, 1);
    const atPay = paycheckAtPay(own, 1, 1_200, 1);
    expect(atPay.contributionAccounts.map((a) => a.annualContribution)).toEqual(
      [1_200],
    );
    expect(yearBeforeIncomeTax(atPay).beforeIncomeTax).toBeCloseTo(55_501.8, 2);
  });

  it("adds its bonus check, less its payroll tax", () => {
    // A 10% bonus, 6,000, pays 372 + 87 = 459: 55,410 + 5,541 = 60,951.
    const { beforeIncomeTax, payrollTax } = yearBeforeIncomeTax(
      paycheck({ bonusPercent: 0.1 }),
    );
    expect(beforeIncomeTax).toBeCloseTo(60_951, 2);
    expect(payrollTax).toBeCloseTo(5_049, 2);
  });

  it("grows Social Security's wage base with the limits, not Additional Medicare's threshold", () => {
    const { taxBrackets } = paycheckAtPay(paycheck(), 1, 0, 1.2);
    expect(taxBrackets.socialSecurityWageBase).toBeCloseTo(221_400, 6);
    expect(taxBrackets.medicareAdditionalThreshold).toBe(200_000);
  });
});
