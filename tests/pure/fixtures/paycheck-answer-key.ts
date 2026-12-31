/**
 * Inputs for the paycheck answer-key suites
 * (`answer-key-paycheck*.test.ts`): the shipped withholding tables and FICA
 * figures shaped as `calculatePaycheck` takes them, and a plain invented
 * job. Nothing here is an expected figure: the tests work those by hand.
 */
import {
  shippedLimits,
  shippedRateTable,
  taxDataLimitMap,
  taxDataWithholding,
} from "../../helpers/tax-data";
import { returnTaxTables } from "@/lib/pure/tax/return-tax-tables";
import type { ReturnTaxTables } from "@/lib/pure/tax/tax";
import { payCalendarDayOf } from "@/lib/utils/date";
import type {
  ContributionAccountInput,
  DeductionLine,
  PayPeriodType,
  TaxBracketInput,
} from "@/lib/pure/paycheck/paycheck.types";
import type { PaycheckInput } from "@/lib/pure/paycheck/paycheck.types";
import type { FilingStatusKey } from "@/lib/config/filing-status";
import { calendarFrom } from "../../helpers/pay-calendar";

export type Year = 2025 | 2026 | 2027;

/** A Friday payday early in each year, giving 26 biweekly paydays. */
const FIRST_PAYDAY: Readonly<Record<Year, string>> = {
  2025: "2025-01-03",
  2026: "2026-01-02",
  2027: "2027-01-08",
};

// ── The shipped tables, as the paycheck reads them ──────────────────────

const limits = taxDataLimitMap();

export function limit(year: Year, key: string): number {
  const v = limits.get(`${year}:${key}`);
  if (v === undefined) throw new Error(`no ${year} ${key}`);
  return v;
}

/**
 * Pub 15-T Worksheet 1A line 1g, as printed (T25, T26 and T27 line 1g):
 * the same every year. An input from the publication, not from `src/`.
 */
function line1g(status: FilingStatusKey, checkbox: boolean): number {
  if (checkbox) return 0;
  return status === "MFJ" ? 12_900 : 8_600;
}

/** The year's withholding table (standard or Step 2(c)) and FICA figures,
 *  shaped as `calculatePaycheck` takes them. */
export function withholdingInput(
  year: Year,
  status: FilingStatusKey,
  checkbox = false,
): TaxBracketInput {
  const row = taxDataWithholding().find(
    (r) =>
      r.taxYear === year &&
      r.filingStatus === status &&
      r.w4Checkbox === checkbox,
  );
  if (!row) throw new Error(`no ${year} ${status} withholding table`);
  return {
    filingStatus: status,
    w4Checkbox: checkbox,
    brackets: row.brackets.map((b, i, all) => ({
      min: b.threshold,
      max: all[i + 1]?.threshold ?? null,
      rate: b.rate,
    })),
    standardDeduction: limit(
      year,
      `standard_deduction_${status.toLowerCase()}`,
    ),
    w4Adjustment: line1g(status, checkbox),
    socialSecurityWageBase: limit(year, "ss_wage_base"),
    socialSecurityRate: limit(year, "fica_ss_rate"),
    medicareRate: limit(year, "fica_medicare_rate"),
    medicareAdditionalRate: limit(year, "fica_medicare_surtax_rate"),
    medicareAdditionalThreshold: limit(year, "fica_medicare_surtax_threshold"),
  };
}

/** The 2026 tables the year's return reads: the status's rate table, standard
 *  deduction and payroll tax terms. */
export function liabilityInput(status: FilingStatusKey): ReturnTaxTables {
  return returnTaxTables(
    shippedRateTable(status),
    status,
    new Map(Object.entries(shippedLimits(2026))),
  );
}

/** A 2026 job paying from Friday January 2 (26 biweekly paydays, the last
 *  December 18), Single, no deductions, no bonus. */
export function job(c: {
  salary: number;
  period: PayPeriodType;
  status?: FilingStatusKey;
  checkbox?: boolean;
  /** W-4 Step 3, dollars a year. */
  w4Credits?: number;
  /** W-4 Step 4(c), dollars a check. */
  extraWithholding?: number;
  year?: Year;
  accounts?: ContributionAccountInput[];
  deductions?: DeductionLine[];
  bonus?: number;
  bonusPercent?: number;
  bonusMonth?: number;
  bonusDay?: number;
}): PaycheckInput {
  const year = c.year ?? 2026;
  return {
    annualSalary: c.salary,
    payPeriod: c.period,
    payWeek: "na",
    payCalendar: calendarFrom(FIRST_PAYDAY[year]),
    supplementalTaxRate: limit(year, "supplemental_tax_rate"),
    supplementalMandatory: {
      rate: limit(year, "supplemental_mandatory_rate"),
      threshold: limit(year, "supplemental_mandatory_threshold"),
    },
    w4CreditsPerYear: c.w4Credits ?? 0,
    additionalFedWithholding: c.extraWithholding ?? 0,
    contributionAccounts: c.accounts ?? [],
    deductions: c.deductions ?? [],
    earnings: [],
    taxBrackets: withholdingInput(year, c.status ?? "Single", c.checkbox),
    limits: {},
    bonusPercent: c.bonusPercent ?? 0,
    bonusMultiplier: 1,
    bonusOverride: c.bonus ?? null,
    monthsInBonusYear: 12,
    bonusMonth: c.bonusMonth ?? null,
    bonusDayOfMonth: c.bonusDay ?? null,
    asOfDate: payCalendarDayOf(`${year}-06-15`),
  };
}

/** A payroll contribution account. */
export function account(c: {
  name: string;
  perCheck: number;
  checks: number;
  treatment: ContributionAccountInput["taxTreatment"];
  rateOfGross?: number;
  fromBonus?: boolean;
  ficaExemptAnnualCap?: number | null;
  employerMatch?: number;
  /** The year's amount when it isn't per check × checks (a percent of
   *  salary: rate × salary). */
  annual?: number;
}): ContributionAccountInput {
  return {
    name: c.name,
    annualContribution:
      c.annual ?? Math.round(c.perCheck * c.checks * 100) / 100,
    perPeriodContribution: c.perCheck,
    rateOfGross: c.rateOfGross ?? null,
    taxTreatment: c.treatment,
    isPayrollDeducted: true,
    fromBonus: c.fromBonus ?? false,
    group: "retirement",
    employerMatch: c.employerMatch ?? 0,
    employerMatchTaxTreatment: "pre_tax",
    employerMatchOnBonus: 0,
    ficaExemptAnnualCap: c.ficaExemptAnnualCap ?? null,
  };
}

/** A paycheck deduction line (pre-tax ones are § 125, FICA-exempt). */
export function deduction(
  name: string,
  amount: number,
  taxTreatment: DeductionLine["taxTreatment"],
): DeductionLine {
  return { name, amount, taxTreatment, ficaExempt: taxTreatment === "pre_tax" };
}
