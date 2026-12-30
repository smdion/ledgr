/** What a working year's pay leaves short of spending: the pay less the tax the year owes on it,
 *  payroll tax and paycheck deductions, beside Social Security and contributions. */
import { parseReturnFilingStatus } from "../../config/filing-status";
import { roundToCents, safeDivide, sumBy } from "../../utils/math";
import { paycheckAtPay, yearBeforeIncomeTax } from "../paycheck/year-take-home";
import { childTaxCreditOf } from "../tax/child-tax-credit";
import { socialSecurityForYear } from "./social-security-income";
import { yearTaxRates } from "./bracket-growth";
import { yearCapContext } from "./spec-routing";
import { computeTaxableSS } from "./tax-estimation";
import { taxAloneOn } from "./projection-year-handlers/work-pay";
import { oneTimeExpenseOf } from "./one-time-expenses";
import { startingSalaryOf } from "./projection-year-handlers/other-wages";
import type { ProjectionReason } from "../../config/projection-notes";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./projection-year-handlers/types";
import type { growYearTaxTables } from "./projection-year-handlers/year-tax-tables";
import type { workingYearWages } from "./projection-year-handlers/working-year-wages";
import type { rmdIncomeByOwner } from "./projection-year-handlers/decumulation-income";

/** A working year's need before any draw (the spending its pay and Social Security leave short),
 *  the RMDs it owes, and the income and tax tables the draw is priced on. */
export function gapYearNeed(
  ctx: ProjectionContext,
  args: {
    year: number;
    age: number;
    /** The part of the year the plan covers (year 0 is partial). */
    fraction: number;
    /** A whole year's pay, by person (`salaryPersonId`'s with one salary for the household). */
    payByPerson: ReadonlyMap<number | undefined, number>;
    /** The year's budget, scaled to `fraction`. */
    budget: number;
    /** Where the year's spending comes from (`spendingSourceOf`). */
    spendingSource: PreYearSetup["source"]["spendingSource"];
    /** The employee's contributions. */
    employeeContributions: number;
    /** The year's W-2 wages as its whole tax year, and the part of them paid in the plan. */
    yearWages: ReturnType<typeof workingYearWages>;
    /** A whole year's HSA payroll money (`fullYearHsaPayroll`). */
    hsaPayroll: number;
    /** The year's tax tables, as a retired year's (65+ deductions included). */
    tables: ReturnType<typeof growYearTaxTables>;
    balances: ProjectionLoopState["balances"];
    /** Each owner's RMD owed this year, which the year's draw takes first. */
    owed: ReturnType<typeof rmdIncomeByOwner>;
  },
) {
  const { input } = ctx;
  const { year, age, fraction, payByPerson, budget, tables } = args;
  const { employeeContributions } = args;
  const wholeYearPay = sumBy([...payByPerson.values()], (p) => p);
  const { decumulationDefaults, filingStatus } = input;
  const taxRates = yearTaxRates(
    decumulationDefaults.distributionTaxRates,
    year,
  );

  const { ssIncome } = socialSecurityForYear(
    input,
    year,
    ctx.inflation.growth(year - input.asOfDate.getFullYear()),
    { spendingShare: fraction, planShare: fraction },
  );
  const paychecks = paychecksBeforeIncomeTax(
    ctx,
    year,
    payByPerson,
    args.hsaPayroll,
  );
  // Pre-tax deductions, such as health premiums, leave federal wages (IRC § 125).
  const wages = Math.max(0, args.yearWages.wages - paychecks.preTaxDeductions);
  const taxableSsOn = (otherIncome: number) =>
    filingStatus ? computeTaxableSS(ssIncome, otherIncome, filingStatus) : 0;
  // The tax on the pay with its taxable Social Security, as a retirement year's work months are
  // priced: the draw's tax is stacked on it (`taxAlone`).
  const taxOn = (income: number) =>
    taxAloneOn(ctx, args.balances, { taxRates, tables }, income);
  const creditOn = childCreditOn(ctx, year);
  const owedOn = (income: number) =>
    Math.max(0, taxOn(income) - creditOn(income));
  const income = wages + taxableSsOn(wages);
  const wagesTax = owedOn(wages);
  // The plan's part of the year pays its wages' part of the tax; pay with no paycheck brings home
  // $0, so it pays none. Social Security's own tax is stacked on the wages.
  const paidPart = safeDivide(paychecks.pay, wholeYearPay, 0);
  const incomeTax =
    wagesTax * args.yearWages.inPlan * paidPart + (owedOn(income) - wagesTax);
  const brought = paychecks.beforeIncomeTax * fraction - incomeTax;
  // Contribution lines inflate with the budget; a typed or carried figure has none.
  const contributionLines =
    args.spendingSource === "budget"
      ? input.budgetContributionLines *
        ctx.inflation.growth(year - input.asOfDate.getFullYear()) *
        fraction
      : 0;
  const spending = Math.max(0, budget - contributionLines);
  const shortfall = spending - (brought + ssIncome - employeeContributions);
  // With no budget there is no spending to fall short of: saving above take-home draws nothing.
  const need = spending > 0 ? roundToCents(Math.max(0, shortfall)) : 0;
  const figures = {
    pay: wholeYearPay * fraction,
    ssIncome,
    contributions: employeeContributions,
    taxOnIncome: roundToCents(incomeTax + paychecks.payrollTax * fraction),
    // What else the paychecks keep: their deductions, less their other pay.
    paycheckDeductions: roundToCents(paychecks.deductions * fraction),
    spending: roundToCents(spending),
  };

  return {
    year,
    age,
    need,
    /** The year's one-time expenses: drawn beside `need`, never part of it, so the year's
     *  saving (sized on `need`) never gives way to them. */
    expense: oneTimeExpenseOf(input, year),
    figures,
    warnings: paychecks.warnings,
    wages,
    taxOnIncome: () => taxOn(income),
    taxableSsOn,
    taxRates,
    tables,
    owed: args.owed,
  };
}

/** The year's child tax credit on the return's income, from the birth years typed on Taxes; none
 *  until they are. */
function childCreditOn({ input }: ProjectionContext, year: number) {
  const birthYears = input.paychecks?.childBirthYears ?? [];
  const { filingStatus, limits } = yearCapContext(input, year);
  const status = parseReturnFilingStatus(filingStatus);
  return status
    ? childTaxCreditOf(birthYears, { year, filingStatus: status, limits })
    : () => 0;
}

/** A whole year of each paid person's paycheck at the year's pay, before income tax and
 *  contributions, and the `pay` it is on. A person paid with no paycheck brings home $0, named in a
 *  warning. */
function paychecksBeforeIncomeTax(
  ctx: ProjectionContext,
  year: number,
  payByPerson: ReadonlyMap<number | undefined, number>,
  hsaPayroll: number,
) {
  const { input } = ctx;
  const warnings: ProjectionReason[] = [];
  const limitsGrowth = ctx.inflation.growthSinceVintage(
    year,
    input.paychecks?.taxYear,
  );
  const paid = [...payByPerson].flatMap(([personId, pay]) => {
    if (pay <= 0) return [];
    const paycheck =
      personId === undefined ? undefined : input.paychecks?.byPerson[personId];
    // Today's pay: the paycheck's year is scaled by the year's pay over it.
    const today =
      personId === undefined ? undefined : startingSalaryOf(input, personId);
    if (paycheck && today !== undefined && today > 0)
      return [{ paycheck, pay, scale: pay / today }];
    // One salary for the household names no one.
    const person =
      personId === undefined ? undefined : ctx.personNameOf(personId);
    warnings.push({ kind: "paycheck-missing", year, person });
    return [];
  });
  // The year's HSA money, shared by each paycheck's part of the pay.
  const total = sumBy(paid, (p) => p.pay);
  const years = paid.map(({ paycheck, pay, scale }) => {
    const hsa = hsaPayroll * safeDivide(pay, total, 0);
    return yearBeforeIncomeTax(
      paycheckAtPay(paycheck, scale, hsa, limitsGrowth),
    );
  });
  return {
    pay: total,
    beforeIncomeTax: sumBy(years, (y) => y.beforeIncomeTax),
    payrollTax: sumBy(years, (y) => y.payrollTax),
    deductions: sumBy(years, (y) => y.deductions),
    preTaxDeductions: sumBy(years, (y) => y.preTaxDeductions),
    warnings,
  };
}

export type GapYearNeed = ReturnType<typeof gapYearNeed>;
