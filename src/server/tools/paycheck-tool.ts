/** The chat's paycheck tool: each person's paycheck and the household's tax. */
import { z } from "zod/v4";
import { filingStatusLabel } from "@/lib/config/display-labels";
import type { ContributionsReading } from "@/lib/pure/contributions/contributions-reading";
import {
  CONTRIBUTION_LEGEND,
  NO_ACTIVE_JOB,
} from "@/server/readings/meanings/contributions";
import {
  PAYCHECK_LEFT_OUT,
  PAYCHECK_MEANINGS as P,
  PERSON_LEGEND,
} from "@/server/readings/meanings/paycheck";
import { figure, RATES, STATE_TAX_LEFT_OUT, table } from "./figures";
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
