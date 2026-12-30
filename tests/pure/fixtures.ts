/**
 * Shared test fixtures — invented input data for calculator validation.
 *
 * A made-up dual-income household: the salaries, deductions and benefit
 * setups are invented and cover each kind of account the paycheck reads.
 */
import type {
  TaxBracketInput,
  DeductionLine,
  ContributionAccountInput,
} from "@/lib/pure/paycheck/paycheck.types";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";
import type { ReturnTaxTables } from "@/lib/pure/tax/tax";
import { payCalendarDayOf } from "@/lib/utils/date";
import { calendarFrom } from "../helpers/pay-calendar";
import { shippedRateTable } from "../helpers/tax-data";

// A single source for the 2026 figures repeated across this
// file's bracket fixtures below, so a January bump is one edit here
// instead of finding every inline copy. (An audit found the standard
// deduction alone hand-copied 35x across 11 test files — this file was
// one of them.) Source: tax-data/us-federal/ (2026, MFJ, ...).
const FIXTURE_STANDARD_DEDUCTION_MFJ_2026 = 32200;
export const FIXTURE_SS_WAGE_BASE_2026 = 184500;

// ── 2026 MFJ Tax Brackets (W-4 2(c) CHECKED) ──
// These are the halved brackets used for paycheck withholding when both spouses work.
// Source: tax-data/us-federal/ tax_brackets (2026, MFJ, true).
export const MFJ_2C_BRACKETS: TaxBracketInput = {
  filingStatus: "MFJ",
  w4Checkbox: true,
  brackets: [
    { min: 0, max: 16100, rate: 0 },
    { min: 16100, max: 28500, rate: 0.1 },
    { min: 28500, max: 66500, rate: 0.12 },
    { min: 66500, max: 121800, rate: 0.22 },
    { min: 121800, max: 217875, rate: 0.24 },
    { min: 217875, max: 272325, rate: 0.32 },
    { min: 272325, max: 400450, rate: 0.35 },
    { min: 400450, max: null, rate: 0.37 },
  ],
  standardDeduction: FIXTURE_STANDARD_DEDUCTION_MFJ_2026,
  w4Adjustment: 0,
  socialSecurityWageBase: FIXTURE_SS_WAGE_BASE_2026,
  socialSecurityRate: 0.062,
  medicareRate: 0.0145,
  medicareAdditionalRate: 0.009,
  medicareAdditionalThreshold: 200000,
};

// ── 2026 MFJ tables for the year's return: the shipped rate table, on
// taxable income (Rev. Proc. 2025-32) ──
export const MFJ_TAXABLE_INCOME_BRACKETS: ReturnTaxTables = {
  brackets: shippedRateTable("MFJ"),
  standardDeduction: FIXTURE_STANDARD_DEDUCTION_MFJ_2026,
  socialSecurityWageBase: FIXTURE_SS_WAGE_BASE_2026,
  socialSecurityRate: 0.062,
  medicareRate: 0.0145,
  medicareAdditionalRate: 0.009,
  medicareAdditionalThreshold: 200000,
};

// ── Person A's Paycheck Input ──
// Salary: $120,000, Biweekly, 2(c) checked
// Deductions: STD $25 LTD $15 (both pre-tax + FICA-exempt)
// Contributions: Roth 401k 10% (payroll-deducted), Roth IRA $250 (NOT payroll), Brokerage $100 (NOT payroll)
const PERSON_A_DEDUCTIONS: DeductionLine[] = [
  { name: "STD", amount: 25.0, taxTreatment: "pre_tax", ficaExempt: true },
  { name: "LTD", amount: 15.0, taxTreatment: "pre_tax", ficaExempt: true },
];

export const PERSON_A_CONTRIBUTIONS: ContributionAccountInput[] = [
  {
    name: "Roth 401k",
    annualContribution: 12000.0, // 120000 * 0.10
    perPeriodContribution: 461.54, // 12000 / 26
    rateOfGross: 0.1,
    taxTreatment: "tax_free",
    isPayrollDeducted: true,
    ficaExemptAnnualCap: null,
    fromBonus: true,
    group: "retirement",
    employerMatch: 3600.0, // 50% match up to 6% = 3% of salary
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "Roth IRA",
    annualContribution: 6500.0, // 250 * 26
    perPeriodContribution: 250,
    rateOfGross: null,
    taxTreatment: "tax_free",
    isPayrollDeducted: false,
    ficaExemptAnnualCap: null,
    fromBonus: true,
    group: "retirement",
    employerMatch: 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "LT Brokerage",
    annualContribution: 2600.0, // 100 * 26
    perPeriodContribution: 100,
    rateOfGross: null,
    taxTreatment: "after_tax",
    isPayrollDeducted: false,
    ficaExemptAnnualCap: null,
    fromBonus: true,
    group: "portfolio",
    employerMatch: 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
];

export const PERSON_A_PAYCHECK_INPUT: PaycheckInput = {
  annualSalary: 120000,
  payPeriod: "biweekly",
  payWeek: "even",
  payCalendar: calendarFrom("2025-01-03"),
  supplementalTaxRate: 0.22,
  supplementalMandatory: { rate: 0.37, threshold: 1_000_000 },
  w4CreditsPerYear: 0,
  additionalFedWithholding: 0,
  contributionAccounts: PERSON_A_CONTRIBUTIONS,
  earnings: [],
  deductions: PERSON_A_DEDUCTIONS,
  taxBrackets: MFJ_2C_BRACKETS,
  limits: {},
  bonusPercent: 0.1,
  bonusMultiplier: 1.0,
  bonusOverride: null,
  monthsInBonusYear: 12,
  bonusMonth: null,
  bonusDayOfMonth: null,
  asOfDate: payCalendarDayOf("2025-03-07"),
};

// ── Person B's Paycheck Input ──
// Salary: $110,000, Biweekly, 2(c) checked
// Deductions: Dental $12, Medical $180, Vision $6 (all pre-tax + FICA-exempt)
// Contributions: Trad 401k 12% (payroll), Roth 401k 6% (payroll), HSA $200 (payroll), ESPP 8% (payroll)
//               Roth IRA $250 (NOT payroll)
const PERSON_B_DEDUCTIONS: DeductionLine[] = [
  { name: "Dental", amount: 12.0, taxTreatment: "pre_tax", ficaExempt: true },
  { name: "Medical", amount: 180.0, taxTreatment: "pre_tax", ficaExempt: true },
  { name: "Vision", amount: 6.0, taxTreatment: "pre_tax", ficaExempt: true },
];

export const PERSON_B_CONTRIBUTIONS: ContributionAccountInput[] = [
  {
    name: "Traditional 401k",
    annualContribution: 13200.0, // 110000 * 0.12
    perPeriodContribution: 507.69, // 13200 / 26
    rateOfGross: 0.12,
    taxTreatment: "pre_tax",
    isPayrollDeducted: true,
    ficaExemptAnnualCap: null,
    fromBonus: false,
    group: "retirement",
    employerMatch: 4400.0, // 100% match up to 4%
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "Roth 401k",
    annualContribution: 6600.0, // 110000 * 0.06
    perPeriodContribution: 253.85, // 6600 / 26
    rateOfGross: 0.06,
    taxTreatment: "tax_free",
    isPayrollDeducted: true,
    ficaExemptAnnualCap: null,
    fromBonus: false,
    group: "retirement",
    employerMatch: 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "HSA",
    annualContribution: 5200.0, // 200 * 26
    perPeriodContribution: 200.0,
    rateOfGross: null,
    taxTreatment: "hsa",
    isPayrollDeducted: true,
    ficaExemptAnnualCap: null, // no FICA-exempt cap set, so this HSA stays in FICA wages
    fromBonus: false,
    group: "portfolio",
    employerMatch: 750,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "ESPP",
    annualContribution: 8800.0, // 110000 * 0.08
    perPeriodContribution: 338.46, // 8800 / 26
    rateOfGross: 0.08,
    taxTreatment: "after_tax",
    isPayrollDeducted: true,
    ficaExemptAnnualCap: null,
    fromBonus: false,
    group: "portfolio",
    employerMatch: 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
  {
    name: "Roth IRA",
    annualContribution: 6500.0,
    perPeriodContribution: 250,
    rateOfGross: null,
    taxTreatment: "tax_free",
    isPayrollDeducted: false,
    ficaExemptAnnualCap: null,
    fromBonus: false,
    group: "retirement",
    employerMatch: 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
  },
];

export const PERSON_B_PAYCHECK_INPUT: PaycheckInput = {
  annualSalary: 110000,
  payPeriod: "biweekly",
  payWeek: "odd",
  payCalendar: calendarFrom("2025-01-10"),
  supplementalTaxRate: 0.22,
  supplementalMandatory: { rate: 0.37, threshold: 1_000_000 },
  w4CreditsPerYear: 0,
  additionalFedWithholding: 0,
  contributionAccounts: PERSON_B_CONTRIBUTIONS,
  earnings: [],
  deductions: PERSON_B_DEDUCTIONS,
  taxBrackets: MFJ_2C_BRACKETS,
  limits: {},
  bonusPercent: 0.15,
  bonusMultiplier: 1.0,
  bonusOverride: null,
  monthsInBonusYear: 12,
  bonusMonth: null,
  bonusDayOfMonth: null,
  asOfDate: payCalendarDayOf("2025-03-07"),
};

export const AS_OF_DATE = new Date("2025-03-07");
