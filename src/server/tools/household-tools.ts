/** The chat's tools for today's money: net worth by year end, each person's
 *  paycheck and the household's tax, and the active budget. */
import { z } from "zod/v4";
import { filingStatusLabel } from "@/lib/config/display-labels";
import { SK_BUDGET_ACTIVE_COLUMN } from "@/lib/constants/settings-keys";
import { clampBudgetColumn } from "@/lib/pure/budget/item-amount";
import type { ContributionsReading } from "@/lib/pure/contributions/contributions-reading";
import { storedInteger } from "@/lib/utils/stored-integer";
import { figure, RATES, STATE_TAX_LEFT_OUT, table } from "./figures";
import {
  BUDGET_MEANINGS as B,
  BUDGET_NOT_SET_UP,
  COLUMN_LEGEND,
  CONTRIBUTION_LEGEND,
  NO_ACTIVE_JOB,
  PAYCHECK_LEFT_OUT,
  PAYCHECK_MEANINGS as P,
  PERSON_LEGEND,
  YEAR_LEGEND,
} from "./household-meanings";
import {
  LABEL_LIMIT,
  untrusted,
  untrustedAll,
  type Untrusted,
} from "./privacy";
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
    "Call this for net worth and how it changed: each year end's net worth, assets, liabilities, all accounts, cash, home and mortgage, gross income and taxes paid; the current year as of its latest snapshot. Each figure carries its meaning in the table's `legend`.",
  input: z.strictObject({}),
  procedure: "netWorth.listHistory",
  args: () => ({}),
  shape: (out) => ({
    dollars:
      "Nominal: each year in its own dollars, not adjusted for inflation.",
    years: table(
      YEAR_LEGEND,
      out.years.map((y) => ({
        year: y.year,
        isCurrentYear: y.isCurrent,
        ...(y.isCurrent ? { snapshotDate: y.snapshotDate } : {}),
        netWorth: y.netWorth,
        netWorthChange: y.change,
        netWorthChangePercent: y.changePercent,
        netWorthChangeToLatest: y.changeToLatest,
        totalAssets: y.totalAssets,
        totalLiabilities: y.totalLiabilities,
        allAccounts: y.portfolioTotal,
        cash: y.cash,
        homeValue: y.houseValue,
        mortgageBalance: y.mortgageBalance,
        otherAssets: y.otherAssets,
        otherLiabilities: y.otherLiabilities,
        grossIncome: y.grossIncome,
        taxesPaid: y.taxesPaid,
      })),
    ),
  }),
});

export const paycheck = defineTool({
  name: "paycheck",
  description:
    "Call this for pay, contributions and this year's tax: each person's regular paycheck under the active Salary and Contribution profiles (gross, withholding, deductions, take-home), their pay for the whole tax year, each person's contributions per account (paid through payroll and outside it, employer match) as the Contributions page shows them, and the household's federal income tax, Social Security and Medicare tax. Federal only: state and local income tax are not modelled. Each figure carries its meaning in `means` or its table's `legend`.",
  input: z.strictObject({}),
  procedure: "projection.readings.getPaycheck",
  args: () => undefined,
  shape: (out) => {
    const tax = out.householdTax;
    const status = out.filingStatus;
    const { contributions } = out;
    return {
      rates: RATES,
      notIncluded: [STATE_TAX_LEFT_OUT, PAYCHECK_LEFT_OUT],
      taxYear: figure(out.taxYear, P.taxYear),
      filingStatus:
        status === null
          ? figure(null, P.filingStatusNone)
          : figure(filingStatusLabel(status), P.filingStatus),
      people: table(
        PERSON_LEGEND,
        out.people.map((p) => ({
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
            salaryPay: p.earnings.salary,
            bonusPay: p.earnings.bonus,
            grossPay: p.earnings.gross,
            takeHomeRegular: p.earnings.netRegular,
            takeHomeBonus: p.earnings.netBonus,
          },
          notes: payNotes(p),
          warnings: untrustedAll(p.paycheck?.warnings ?? []),
        })),
      ),
      household: {
        grossPay:
          out.householdIncome &&
          figure(out.householdIncome.gross, P.incomeGross),
        wageAgi:
          out.householdIncome &&
          figure(out.householdIncome.federalWages, P.federalWages),
        tax: tax && {
          taxableIncome: figure(tax.taxableIncome, P.taxableIncome),
          federalIncomeTax: figure(tax.federalTax, P.federalIncomeTax),
          socialSecurityTax: figure(tax.ficaSS, P.socialSecurityTax),
          medicareTax: figure(tax.ficaMedicare, P.medicareTax),
          federalAndFicaTax: figure(tax.totalTax, P.federalAndFicaTax),
          federalEffectiveRate: figure(
            tax.effectiveRate,
            P.federalEffectiveRate,
          ),
          marginalRate: figure(tax.marginalRate, P.marginalRate),
        },
      },
      contributions: {
        taxYear: figure(contributions.year, P.taxYear),
        people: table(
          CONTRIBUTION_LEGEND,
          contributions.people.map((p) => ({
            name: untrusted(p.name, LABEL_LIMIT),
            ...(p.status === "noActiveJob" && { note: NO_ACTIVE_JOB }),
            accounts: p.accounts.map(accountRow),
            totalWithoutMatch: p.totalWithoutMatch,
            totalWithMatch: p.totalWithMatch,
          })),
        ),
        joint: table(CONTRIBUTION_LEGEND, [
          {
            accounts: contributions.joint.accounts.map(accountRow),
            totalWithoutMatch: contributions.joint.totalWithoutMatch,
            totalWithMatch: contributions.joint.totalWithMatch,
          },
        ]),
      },
      warnings: untrustedAll([
        ...new Set([
          ...(tax?.warnings ?? []),
          ...out.unknownTypeNotes,
          ...contributions.notes,
        ]),
      ]),
    };
  },
});

/** One account group's contributions, its label as untrusted text. */
function accountRow({
  label,
  ...figures
}: ContributionsReading["people"][number]["accounts"][number]) {
  return { account: untrusted(label, LABEL_LIMIT), ...figures };
}

/** What a person's year leaves out: pay before a job's start, an undated
 *  bonus of a job ending this year, a job not started yet. */
function payNotes(person: {
  yearPayNote?: { startDate: string } | null;
  bonusNotCounted?: readonly string[];
  upcomingJob?: { employerName: string; startDate: string } | null;
}) {
  const notes: { note: string; employer?: Untrusted }[] = [];
  if (person.yearPayNote)
    notes.push({
      note: `Pay before this job started on ${person.yearPayNote.startDate} isn't in this year's figures.`,
    });
  for (const employer of person.bonusNotCounted ?? [])
    notes.push({
      note: "This employer's bonus has no date, so this year's figures leave it out.",
      employer: untrusted(employer, LABEL_LIMIT),
    });
  if (person.upcomingJob)
    notes.push({
      note: `A job at this employer starts on ${person.upcomingJob.startDate}; there is no paycheck until then, so salary is 0.`,
      employer: untrusted(person.upcomingJob.employerName, LABEL_LIMIT),
    });
  return notes;
}

export const budget = defineTool({
  name: "budget",
  description:
    "Call this for today's budget: the active Budget profile's columns (spending levels), which one is the household's budget, each column's monthly totals and categories with their items, the budget for the year, and the monthly take-home the budget counts. Each figure carries its meaning in `means` or its table's `legend`.",
  input: z.strictObject({}),
  procedure: "budget.computeActiveSummary",
  // The Budget page's column: the saved active column, else the first.
  args: async (_input, caller) => {
    const settings = await caller.settings.appSettings.list();
    const saved = settings.find((s) => s.key === SK_BUDGET_ACTIVE_COLUMN);
    return { selectedColumn: storedInteger(saved?.value, 0) };
  },
  shape: (out, query) => {
    if (out.profile === null)
      return { ready: false as const, answer: BUDGET_NOT_SET_UP };
    const active = clampBudgetColumn(out.profile, query?.selectedColumn ?? 0);
    return {
      ready: true as const,
      profile: untrusted(out.profile.name, LABEL_LIMIT),
      activeColumn: figure(labelAt(out.columnLabels, active), B.activeColumn),
      annualTotal: figure(
        out.weightedAnnualTotal,
        out.columnMonths ? B.annualTotalByMonths : B.annualTotal,
      ),
      netMonthlyIncome: figure(out.netMonthlyIncome, B.netMonthlyIncome),
      columns: table(
        COLUMN_LEGEND,
        out.allColumnResults.map((column, index) => ({
          label: labelAt(out.columnLabels, index),
          active: index === active,
          months: out.columnMonths?.[index] ?? null,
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
      ),
      warnings: untrustedAll(out.result.warnings),
    };
  },
});
