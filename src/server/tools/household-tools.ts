/** The chat's tools for today's money: net worth by year end, each person's
 *  paycheck and the household's tax, and the active budget. */
import { z } from "zod/v4";
import { LABEL_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";

/** A paycheck's deduction lines as name and amount per check. */
function lines(deductions: readonly { name: string; amount: number }[]) {
  return deductions.map(({ name, amount }) => ({
    name: untrusted(name, LABEL_LIMIT),
    amount,
  }));
}

/** A budget column's label, or null where the profile names none. */
function labelAt(labels: readonly string[], index: number) {
  const label = labels[index];
  return label === undefined ? null : untrusted(label, LABEL_LIMIT);
}

export const netWorthHistory = defineTool({
  name: "net_worth_history",
  description:
    "The household's net worth at each year end, the current year as of today: assets, liabilities, portfolio, cash, home value and mortgage, income and taxes paid.",
  input: z.strictObject({}),
  procedure: "netWorth.listHistory",
  args: () => ({}),
  shape: (out) => ({
    units:
      "Dollars as recorded at each year end, not adjusted for inflation. The home is at market value.",
    years: out.years.map((y) => ({
      year: y.year,
      isCurrentYear: y.isCurrent,
      netWorth: y.netWorth,
      totalAssets: y.totalAssets,
      totalLiabilities: y.totalLiabilities,
      portfolio: y.portfolioTotal,
      cash: y.cash,
      homeValue: y.houseValue,
      mortgageBalance: y.mortgageBalance,
      otherAssets: y.otherAssets,
      otherLiabilities: y.otherLiabilities,
      grossIncome: y.grossIncome,
      taxesPaid: y.taxesPaid,
    })),
  }),
});

export const paycheck = defineTool({
  name: "paycheck",
  description:
    "Each person's regular paycheck under the active Salary and Contribution profiles (gross, withholding, deductions, net pay) and this tax year's pay, plus the household's income and tax for the year.",
  input: z.strictObject({}),
  procedure: "paycheck.computeSummary",
  args: () => ({}),
  shape: (out) => ({
    units:
      "perCheck: one regular paycheck. thisYear and household: this tax year's dollars.",
    assumptionsUsed: {
      taxYear: out.taxYear,
      filingStatus: out.filingStatus,
      filingStatusSource: out.filingStatusSource,
    },
    people: out.people.map((p) => ({
      name: untrusted(p.person.name, LABEL_LIMIT),
      salary: p.salary,
      perCheck: p.paycheck && {
        payFrequency: p.paycheck.payFrequencyLabel,
        gross: p.paycheck.gross,
        preTaxDeductions: lines(p.paycheck.preTaxDeductions),
        federalWithholding: p.paycheck.federalWithholding,
        socialSecurity: p.paycheck.ficaSS,
        medicare: p.paycheck.ficaMedicare,
        postTaxDeductions: lines(p.paycheck.postTaxDeductions),
        netPay: p.paycheck.netPay,
        nextPayDate: p.paycheck.nextPayDate,
      },
      thisYear: p.earnings && {
        salary: p.earnings.salary,
        bonus: p.earnings.bonus,
        gross: p.earnings.gross,
        netRegular: p.earnings.netRegular,
        netBonus: p.earnings.netBonus,
      },
      warnings: untrustedAll(p.paycheck?.warnings ?? []),
    })),
    household: {
      income: out.householdIncome && {
        gross: out.householdIncome.gross,
        federalWages: out.householdIncome.federalWages,
      },
      tax: out.householdTax && {
        taxableIncome: out.householdTax.taxableIncome,
        federalTax: out.householdTax.federalTax,
        socialSecurity: out.householdTax.ficaSS,
        medicare: out.householdTax.ficaMedicare,
        totalTax: out.householdTax.totalTax,
        effectiveRate: out.householdTax.effectiveRate,
        marginalRate: out.householdTax.marginalRate,
      },
    },
    warnings: untrustedAll([
      ...(out.householdTax?.warnings ?? []),
      ...out.unknownTypeNotes,
    ]),
  }),
});

export const budget = defineTool({
  name: "budget",
  description:
    "The active budget profile: for each of its columns (spending levels), the monthly total, essential and discretionary totals, and each category with its items; plus the household's monthly take-home pay.",
  input: z.strictObject({}),
  procedure: "budget.computeActiveSummary",
  args: () => ({}),
  shape: (out) => {
    if (out.profile === null) return { ready: false as const };
    return {
      ready: true as const,
      units: "Monthly dollars, as entered (today's dollars).",
      profile: untrusted(out.profile.name, LABEL_LIMIT),
      netMonthlyIncome: out.netMonthlyIncome,
      columns: out.allColumnResults.map((column, index) => ({
        label: labelAt(out.columnLabels, index),
        totalMonthly: column.totalMonthly,
        essentialTotal: column.essentialTotal,
        discretionaryTotal: column.discretionaryTotal,
        categories: column.categories.map((c) => ({
          name: untrusted(c.name, LABEL_LIMIT),
          total: c.total,
          items: c.items.map((i) => ({
            label: untrusted(i.label, LABEL_LIMIT),
            amount: i.amount,
            essential: i.isEssential,
          })),
        })),
      })),
      warnings: untrustedAll(out.result.warnings),
    };
  },
});
