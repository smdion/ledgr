/** The paycheck reading: each person's regular paycheck and year under the active profiles, their
 *  contributions per account (through payroll and outside it), and the household's federal tax. */
import { z } from "zod/v4";
import { filingStatusLabel } from "@/lib/config/display-labels";
import {
  RETURN_NOT_COVERED,
  THIRD_ADULT_LEFT_OUT,
} from "@/lib/config/plan-exclusions";
import { planYear } from "@/lib/utils/plan-year";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import { ledgr } from "@/server/readings/ledgr-text";
import {
  PAYCHECK_LEFT_OUT,
  PAYCHECK_MEANINGS as P,
  PERSON_MEANINGS as M,
} from "@/server/readings/meanings/paycheck";
import { STATE_TAX_LEFT_OUT, type Meaning } from "@/server/tools/figures";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";
import type { QueryOutput } from "@/server/tools/registry";
import {
  CONTRIBUTION_SPECS,
  jointContributions,
  personContributions,
} from "./contributions";

const setting = (meaning: Meaning): FigureSpec => ({
  meaning,
  basis: "setting",
});
const money = (meaning: Meaning): FigureSpec => ({
  ...setting(meaning),
  dollars: { today: true },
});
/** A figure on a Taxes page card: the filing status, and the year's tax. */
const onTaxes =
  (card: string) =>
  (spec: FigureSpec): FigureSpec => ({
    ...spec,
    shownOn: { page: "Taxes this year", card },
  });
const filing = onTaxes("Filing Status");
const taxCard = onTaxes("Projected tax");
const SPECS = {
  taxYear: taxCard(setting(P.taxYear)),
  filingStatus: filing(setting(P.filingStatus)),
  noFilingStatus: filing(setting(P.noFilingStatus)),
  incomeGross: taxCard(money(P.incomeGross)),
  federalWages: taxCard(money(P.federalWages)),
  taxableIncome: taxCard(money(P.taxableIncome)),
  federalIncomeTax: taxCard(money(P.federalIncomeTax)),
  socialSecurityTax: taxCard(money(P.socialSecurityTax)),
  medicareTax: taxCard(money(P.medicareTax)),
  federalAndFicaTax: taxCard(money(P.federalAndFicaTax)),
  federalEffectiveRate: taxCard(setting(P.federalEffectiveRate)),
  marginalRate: taxCard(setting(P.marginalRate)),
  salary: { ...money(M.salary), period: { every: "year" as const } },
  payFrequency: setting(M.payFrequency),
  checksPerYear: setting(M.checksPerYear),
  budgetChecksPerMonth: setting(M.budgetChecksPerMonth),
  nextPayDate: setting(M.nextPayDate),
  gross: money(M.gross),
  preTaxDeduction: money(M.preTaxDeduction),
  postTaxDeduction: money(M.postTaxDeduction),
  federalWithholding: money(M.federalWithholding),
  socialSecurity: money(M.socialSecurity),
  medicare: money(M.medicare),
  netPay: money(M.netPay),
  salaryPay: money(M.salaryPay),
  bonusPay: money(M.bonusPay),
  grossPay: money(M.grossPay),
  takeHomeRegular: money(M.takeHomeRegular),
  takeHomeBonus: money(M.takeHomeBonus),
  jobStart: setting(M.jobStart),
  bonusCounted: setting(M.bonusCounted),
  upcomingJobStart: setting(M.upcomingJobStart),
  ...CONTRIBUTION_SPECS,
};

type Reading = QueryOutput<"projection.readings.getPaycheck">;
type F = FigureBuilder<keyof typeof SPECS>;
type Person = Reading["people"][number];

/** One check's figures: how often, gross, each deduction under its name, withholding,
 *  take-home. `budgetChecks` is how many a month the budget counts. */
function perCheck(
  f: F,
  check: NonNullable<Person["paycheck"]>,
  budgetChecks: number,
): FigureId[] {
  const deductions = (
    name: "preTaxDeduction" | "postTaxDeduction",
    lines: readonly { name: string; amount: number }[],
  ) =>
    lines.flatMap((d) =>
      f.within("deduction", untrusted(d.name, LABEL_LIMIT), () => [
        f.money(name, d.amount),
      ]),
    );
  return [
    f.text("payFrequency", ledgr(check.payFrequencyLabel)),
    f.count("checksPerYear", check.periodsPerYear),
    f.countAsSet("budgetChecksPerMonth", budgetChecks),
    f.money("gross", check.gross),
    ...deductions("preTaxDeduction", check.preTaxDeductions),
    f.money("federalWithholding", check.federalWithholding),
    f.money("socialSecurity", check.ficaSS),
    f.money("medicare", check.ficaMedicare),
    ...deductions("postTaxDeduction", check.postTaxDeductions),
    f.money("netPay", check.netPay),
    ...(check.nextPayDate ? [f.date("nextPayDate", check.nextPayDate)] : []),
  ];
}

/** This year's pay, and what the year leaves out: pay before a job's start, an undated bonus,
 *  a job not started yet. */
function year(f: F, p: Person): FigureId[] {
  const e = p.earnings;
  const next = "upcomingJob" in p ? p.upcomingJob : null;
  const employer = (name: string, build: () => FigureId) =>
    f.within("employer", untrusted(name, LABEL_LIMIT), build);
  return [
    ...(e
      ? [
          f.money("salaryPay", e.salary),
          f.money("bonusPay", e.bonus),
          f.money("grossPay", e.gross),
          f.money("takeHomeRegular", e.netRegular),
          f.money("takeHomeBonus", e.netBonus),
        ]
      : []),
    ...(p.yearPayNote ? [f.date("jobStart", p.yearPayNote.startDate)] : []),
    ...p.bonusNotCounted.map((name) =>
      employer(name, () => f.yesNo("bonusCounted", false)),
    ),
    ...(next
      ? [
          employer(next.employerName, () =>
            f.date("upcomingJobStart", next.startDate),
          ),
        ]
      : []),
  ];
}

/** The household's pay and federal tax. */
function household(f: F, r: Reading): FigureId[] {
  const income = r.householdIncome;
  const tax = r.householdTax;
  return [
    ...(income
      ? [
          f.money("incomeGross", income.gross),
          f.money("federalWages", income.federalWages),
        ]
      : []),
    ...(tax
      ? [
          f.money("taxableIncome", tax.taxableIncome),
          f.money("federalIncomeTax", tax.federalTax),
          f.money("socialSecurityTax", tax.ficaSS),
          f.money("medicareTax", tax.ficaMedicare),
          f.money("federalAndFicaTax", tax.totalTax),
          f.rateTenths("federalEffectiveRate", tax.effectiveRate),
          f.rateTenths("marginalRate", tax.marginalRate),
        ]
      : []),
  ];
}

/** The paycheck reading's envelope parts: one answer, every figure in it. */
function paycheckParts(r: Reading, f: F): EnvelopeParts {
  const status = r.filingStatus;
  const { contributions } = r;
  const forYear = `for ${r.taxYear}`;
  const person = (p: Person) => {
    const own = contributions.people.find((c) => c.personId === p.person.id);
    return f.within("person", untrusted(p.person.name, LABEL_LIMIT), () => [
      ...(p.salary === null ? [] : [f.money("salary", p.salary)]),
      ...(p.paycheck
        ? f.during({ every: "paycheck" }, () =>
            perCheck(f, p.paycheck!, p.budgetPerMonth),
          )
        : []),
      ...f.during(forYear, () => year(f, p)),
      ...(own ? f.during(forYear, () => personContributions(f, own)) : []),
    ]);
  };
  // Built in the order they're listed: the household, each person, the joint accounts.
  const figures = [
    f.year("taxYear", planYear(r.taxYear, [])),
    status === null
      ? f.text("noFilingStatus", ledgr("Not set"))
      : f.text("filingStatus", ledgr(filingStatusLabel(status))),
    ...f.during(forYear, () => household(f, r)),
    ...r.people.flatMap(person),
    ...f.during(forYear, () => jointContributions(f, contributions.joint)),
  ];
  const warnings = r.people.flatMap((p) => p.paycheck?.warnings ?? []);
  return {
    asOf: null,
    answers: [{ basis: "setting", leads: true, figures }],
    notes: [
      ...new Set([
        ...(r.returnNotCovered ? [RETURN_NOT_COVERED[r.returnNotCovered]] : []),
        ...(r.householdTax && r.thirdAdultLeftOut
          ? [THIRD_ADULT_LEFT_OUT]
          : []),
        ...warnings,
        ...(r.householdTax?.warnings ?? []),
        ...r.unknownTypeNotes,
        ...contributions.notes,
        ...contributions.people.flatMap((p) =>
          p.limits.flatMap((l) => l.medicareNote ?? []),
        ),
      ]),
    ],
    leavesOut: [ledgr(STATE_TAX_LEFT_OUT), ledgr(PAYCHECK_LEFT_OUT)],
  };
}

export const paycheck = defineReading({
  key: "paycheck",
  procedure: "projection.readings.getPaycheck",
  shownOn: { page: "Paycheck", card: "Pay stub (one check)" },
  figures: SPECS,
  tool: {
    name: "paycheck",
    answers:
      "Call this for pay, contributions and this year's tax: each person's regular paycheck under the active Salary and Contribution profiles (gross, withholding, each deduction, take-home), their pay for the whole tax year, each person's contributions per account (paid through payroll and outside it, employer match) as the Contributions page shows them, the money that has gone into each so far this year, each IRS limit and the room left under it, and the household's federal income tax, Social Security and Medicare tax. Federal only: state and local income tax are not modelled. A figure's `of` lists what it belongs to, outermost first, each with its kind: a person or the joint accounts, then an account, a deduction or an employer.",
    notFor:
      "It doesn't give the savings rate (savings_rate does), a past paycheck, or what-if pay.",
    input: z.strictObject({}),
    args: () => undefined,
  },
  // No Simulation run: nothing counts from the request's instant.
  read: () => ({}),
  envelope: paycheckParts,
});
