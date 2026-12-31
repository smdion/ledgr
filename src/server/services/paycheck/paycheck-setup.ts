/** The Paycheck page's paycheck inputs: the household's data under a profile pair, tax year and
 *  What-If, loaded and capped, and each job's input built from it. */
import { z } from "zod/v4";
import { summarySelectionFields } from "@/server/services/profile-selection";
import {
  zSandboxSalaryEntries,
  zSandboxDeductionEdits,
  zSandboxDeductionAdditions,
  zSandboxContribActiveFields,
  zSandboxContribAdditions,
} from "@/lib/pure/household/what-if.schema";
import type { Db } from "@/lib/db";
import type { Reads, RequestScope } from "@/server/data/request-scope";
import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { loadKnownYear } from "@/server/services/contributions/known-year";
import { atYearValue } from "@/lib/pure/contributions/contribution-caps";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import {
  incompleteRowNotes,
  loadPageContributionAccounts,
} from "@/server/services/contributions/unknown-type-notes";
import * as schema from "@/lib/db/schema";
import { loadEffectiveSalaryProfileNoted } from "@/server/services/profiles/salary-profile-notes";
import {
  applyContribActiveFields,
  buildSandboxContribRow,
  loadAndApplyContribProfile,
} from "@/server/services/contributions/profile";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import { getAllPeople, listJobs } from "@/server/data/people";
import { loadPaycheckTaxRows } from "@/server/data/tax-tables";
import { countedJobs, jobsInYear } from "@/lib/pure/household/profiles";
import {
  applySandboxSalaryEntries,
  resolveCompensation,
  applyActiveSalary,
  applyActiveBonusTerms,
  contributionPay,
} from "@/lib/pure/household/compensation";
import {
  buildPaycheckInputForJob,
  jobCheckBasis,
} from "@/lib/pure/paycheck/paycheck-input";
import {
  buildContribAccounts,
  withBankLines,
  withMoneyIn,
} from "@/lib/pure/contributions/paycheck-accounts";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { fullYearJobs } from "@/lib/pure/paycheck/full-year-jobs";
import { yearReadOn } from "@/lib/pure/paycheck/year-read-on";
import { jobChecksThrough } from "@/lib/pure/paycheck/ended-job-pay";
import { toNumber } from "@/lib/utils/numbers";
import { type PayCalendarDay, payCalendarDay } from "@/lib/utils/date";
import { getPeriodsPerYear } from "@/lib/config/pay-periods";
import type { DeductionLine } from "@/lib/pure/paycheck/paycheck.types";
import {
  deductionLine,
  jobEarningLines,
} from "@/lib/pure/paycheck/paycheck-lines";
import { ficaCapContext } from "@/lib/pure/contributions/irs-limits";
import { buildBracketInput } from "@/lib/pure/paycheck/withholding";
import type { FilingStatusKey } from "@/lib/config/filing-status";
import { rateTableFor } from "@/lib/pure/tax/rate-tables";
import { incomeTaxRateTables } from "@/server/services/tax/installed-tax-files";
import {
  candidateYears,
  readWithholdingTables,
  resolvePaycheckTaxParams,
} from "@/lib/pure/tax/resolve-tax-params";

export const zPaycheckSummaryInput = z
  .object({
    ...summarySelectionFields,
    /** The What-If tab's hand-edited salary/bonus entries — highest
     *  precedence tier, above the Salary Profile. See applySandboxSalaryEntries. */
    sandboxSalaryEntries: zSandboxSalaryEntries,
    /** The What-If tab's hand-edited amount for an existing deduction. */
    sandboxDeductionEdits: zSandboxDeductionEdits,
    /** The What-If tab's hand-added hypothetical deductions. */
    sandboxDeductionAdditions: zSandboxDeductionAdditions,
    /** The What-If tab's hand-edited contribution account values —
     *  one more layer on top of the picked Contribution Profile's own
     *  overrides, via the SAME applyContribActiveFields merge. */
    sandboxContribActiveFields: zSandboxContribActiveFields,
    /** The What-If tab's hand-added hypothetical contribution
     *  accounts — no DB row, personId-keyed. */
    sandboxContribAdditions: zSandboxContribAdditions,
  })
  .optional();

/** The note for a paycheck year priced on an earlier year's withholding tables. */
function withholdingStandInNote(taxYear: number, withholdingYear: number) {
  return `${taxYear}'s withholding tables (Tax Brackets) are not all stored yet, so withholding reads ${withholdingYear}'s. An admin can add them in Settings → Reference Data.`;
}

/** The household's people, jobs, capped contributions and withholding tables under a profile
 *  pair, tax year and What-If: what each job's paycheck input is built from. */
export async function loadPaycheckData(
  ctx: { db: Db; scope: Pick<RequestScope, "asOf" | "hasYearEnded"> & Reads },
  input: z.output<typeof zPaycheckSummaryInput>,
) {
  const deductionEditMap = new Map(
    (input?.sandboxDeductionEdits ?? []).map((e) => [e.id, e.amountPerPeriod]),
  );
  const [
    people,
    allJobs,
    allDeductions,
    { known: allContributions, notes: accountNotes },
    taxRows,
    allEarnings,
    rateTables,
  ] = await Promise.all([
    ctx.scope.load(getAllPeople),
    ctx.scope.load(listJobs),
    ctx.db.select().from(schema.paycheckDeductions),
    loadPageContributionAccounts(ctx.db, ctx.scope),
    ctx.scope.load(loadPaycheckTaxRows),
    ctx.scope.load(listPaycheckEarnings),
    incomeTaxRateTables(ctx.db),
  ]);

  // The request's local day on the pay calendar.
  const today = payCalendarDay(ctx.scope.asOf);
  const asOfYear = today.getFullYear();
  const pickedYear = input?.taxYearOverride;
  // The tables' year: a picked year (empty with none stored), else as of or a stand-in. The
  // year being priced, which ages and the law's dates read, is never a stand-in.
  const defaultTax = resolvePaycheckTaxParams(taxRows, asOfYear);
  // Same resolver as the engine: the picked year's limits, else the as-of year's. A year with
  // no withholding tables yet reads the newest earlier year's, named in a note.
  const resolvedTax =
    pickedYear == null
      ? defaultTax
      : resolvePaycheckTaxParams(taxRows, asOfYear, pickedYear);
  const defaultTaxYear = defaultTax.resolvedYear;
  const taxYear = pickedYear ?? defaultTaxYear;
  const pricedYear = pickedYear ?? asOfYear;
  // The day the priced year is read on: its jobs and every check count below.
  const readOn = yearReadOn(today, pricedYear);
  const asOfDate = readOn.day;
  const withholdingYear = resolvedTax?.sectionYears.withholding;
  const { tables: allBrackets, rateNotesOf } = readWithholdingTables(
    taxRows.withholdingBrackets.filter((b) => b.taxYear === withholdingYear),
  );
  // The notes for the tables a paycheck read: an earlier year's, a negative rate.
  const tableNotesOf = (used: ReadonlySet<(typeof allBrackets)[number]>) => [
    ...(withholdingYear != null && withholdingYear !== taxYear
      ? [withholdingStandInNote(taxYear, withholdingYear)]
      : []),
    ...rateNotesOf(used),
  ];
  const priced = new Set<(typeof allBrackets)[number]>(); // the tables read
  /** A filing status's income tax rate table, for the year's return; undefined for a year with
   *  no tax tables. */
  const rateTableOf = (status: FilingStatusKey) =>
    withholdingYear == null
      ? undefined
      : rateTableFor(rateTables, withholdingYear, status);

  const limitsRecord: Record<string, number> = resolvedTax?.limits ?? {};
  const limitsMap = new Map<string, number>(Object.entries(limitsRecord));

  // Salaries: the What-If sandbox first, then the Salary Profile (no id: the active one).
  const effectiveSalaryMap = applySandboxSalaryEntries(
    input?.sandboxSalaryEntries,
    new Map(),
  );
  const {
    salaryMap: salaryProfileActiveMap,
    notes: salaryNotes,
    lacksProfile: lacksSalaryProfile,
  } = await loadEffectiveSalaryProfileNoted(
    ctx.db,
    input?.salaryProfileId,
    allJobs,
    countedJobs(allJobs, asOfDate),
    // The year's pay takes in a job that ended in it; a full year at today's rate doesn't.
    input?.isFullYear
      ? undefined
      : people.flatMap((p) => jobsInYear(allJobs, p.id, pricedYear)),
  );
  const profileResult = await loadAndApplyContribProfile(
    ctx.db,
    input?.contributionProfileId,
    allContributions,
    allJobs,
    salaryProfileActiveMap,
    allDeductions,
  );
  // Accounts with no active value here are excluded, and each person's card says so.
  const accountActiveFields = profileResult.contribActiveFields;
  // The What-If tab's sandbox edits apply last, through the same merge function.
  const sandboxed = applyContribActiveFields(
    profileResult.contribs,
    input?.sandboxContribActiveFields ?? {},
    true,
  );
  // What-If additions: this request only, never written; a negative id is never a stored row's.
  for (const [i, addition] of (
    input?.sandboxContribAdditions ?? []
  ).entries()) {
    sandboxed.push(buildSandboxContribRow(addition, -(i + 1)));
  }
  const effectiveJobs = input?.isFullYear
    ? fullYearJobs(profileResult.jobs, asOfDate)
    : profileResult.jobs;
  const contributionAccounts = {
    known: allContributions,
    notes: [
      ...accountNotes,
      ...salaryNotes,
      ...(await incompleteRowNotes(
        ctx.db,
        sandboxed,
        effectiveJobs,
        asOfDate,
        lacksSalaryProfile,
      )),
    ],
  };
  // The IRS-limit cap pass: every figure below reads the capped value. A
  // picked year caps at its stored limits; none picked or stored, at the priced year's.
  const capHousehold = await loadCapHousehold(
    ctx.db,
    people,
    pickedYear != null && resolvedTax ? resolvedTax.limits : null,
    asOfDate,
    pricedYear,
    ctx.scope,
  );
  const contributionsThisYear = capForRequestWithYearMoney(
    sandboxed,
    capHousehold,
    effectiveJobs,
    salaryProfileActiveMap,
    effectiveSalaryMap,
    // None is in for a year that hasn't begun, and a full year at today's rate counts none.
    readOn.isAhead || input?.isFullYear
      ? undefined
      : await loadKnownYear(
          ctx.db,
          asOfDate,
          ctx.scope,
          readOn.hasEnded || ctx.scope.hasYearEnded,
        ),
  );
  return {
    input,
    deductionEditMap,
    people,
    allJobs,
    contributionAccounts,
    allEarnings,
    allContributions,
    resolvedTax,
    taxYear,
    pricedYear,
    yearChips: { taxYears: candidateYears(taxRows).reverse(), defaultTaxYear },
    allBrackets,
    tableNotesOf,
    priced,
    rateTableOf,
    limitsRecord,
    limitsMap,
    effectiveSalaryMap,
    salaryProfileActiveMap,
    lacksSalaryProfile,
    profileResult,
    accountActiveFields,
    effectiveJobs,
    asOfYear,
    asOfDate,
    readOn,
    capHousehold,
    effectiveContributions: contributionsThisYear.rows,
    /** Each row's money this tax year, by row id, when asked (rowYearMoney). */
    contributionYearMoney: contributionsThisYear.yearMoney,
    /** The Projected view's rows and their year's money. */
    projectedContributions: contributionsThisYear.projected(),
  };
}

export type PaycheckData = Awaited<ReturnType<typeof loadPaycheckData>>;

/**
 * One job's paycheck inputs (W-4, Salary Profile salary/bonus, deductions, other pay,
 * contributions), held or ended this year. `sandbox`: apply the What-If (the shown job only).
 * `endedOn`: an ended job's last day, which prices it. `view`: the contributions a view's year reads,
 * today's plan (Projected), what the year puts in (Year-end) or what the paid checks have (Year to
 * date); without one, the next check's. Null when the Salary Profile entry is incomplete.
 */
export function jobPaycheckSetup(
  data: PaycheckData,
  job: PaycheckData["effectiveJobs"][number],
  person: PaycheckData["people"][number],
  opts: { sandbox: boolean; endedOn?: PayCalendarDay; view?: ViewMode },
) {
  const { input, allBrackets, salaryProfileActiveMap, limitsMap } = data;
  const { effectiveSalaryMap, limitsRecord, pricedYear, asOfDate } = data;
  const { resolvedTax } = data;
  // job.w4FilingStatus is undefined when this job has no entry in
  // the active Salary Profile (an entry is always complete — see
  // mergeSalaryProfileJobFields): no bracket row = incomplete.
  const bracketRow = allBrackets.find(
    (b) =>
      b.filingStatus === job.w4FilingStatus &&
      b.w4Checkbox === job.w4Box2cChecked,
  );
  if (!bracketRow || !resolvedTax) return null;
  data.priced.add(bracketRow);
  // A job has no salary/bonus of its own — the Salary Profile, then
  // (current job only) the What-If sandbox.
  const pricedOn = opts.endedOn ?? asOfDate;
  const comp = resolveCompensation(
    salaryProfileActiveMap,
    job.id,
    pricedOn.getFullYear(),
  );
  if (!comp) return null;
  const salary = opts.sandbox
    ? applyActiveSalary(person.id, comp.salary, effectiveSalaryMap)
    : comp.salary;
  const periodsPerYear = getPeriodsPerYear(job.payPeriod!);
  const taxBracketInput = buildBracketInput(bracketRow, limitsMap);
  // Profile-resolved deductions, then (current job) the What-If's
  // edits — the same arithmetic every deduction goes through.
  const jobDeductions = data.profileResult.deductions.filter(
    (d) => d.jobId === job.id,
  );
  const deductions: DeductionLine[] = jobDeductions.map((d) =>
    deductionLine(
      d,
      (opts.sandbox ? data.deductionEditMap.get(d.id) : undefined) ??
        toNumber(String(d.amountPerPeriod)),
    ),
  );
  const earningLinesForJob = jobEarningLines(
    data.allEarnings,
    job.id,
    salaryProfileActiveMap.get(job.id),
  );
  if (opts.sandbox)
    for (const addition of input?.sandboxDeductionAdditions ?? []) {
      if (addition.personId !== person.id) continue;
      deductions.push(
        deductionLine(
          {
            deductionName: addition.name,
            isPretax: addition.isPretax,
            ficaExempt: addition.ficaExempt,
          },
          addition.amountPerPeriod,
        ),
      );
    }
  // A held job: its active contributions, plus the person's own for the shown job. An ended
  // job: every contribution it carried (it can't tell when one was switched off), never the
  // person's own.
  const contributionsOf = (view: ViewMode | undefined) => {
    if (view === undefined) return data.effectiveContributions;
    if (view === "projected") return data.projectedContributions.rows;
    return data.effectiveContributions.map(atYearValue);
  };
  const contributions = contributionsOf(opts.view);
  const jobContributions = contributions.filter(
    (c) => c.jobId === job.id && (opts.endedOn ? true : c.isActive),
  );
  const personalContributions = opts.sandbox
    ? contributions.filter(
        (c) =>
          c.jobId === null &&
          c.personId === person.id &&
          c.isActive &&
          c.ownership !== "joint",
      )
    : [];
  const bonusTerms = opts.sandbox
    ? applyActiveBonusTerms(effectiveSalaryMap.get(person.id), comp.terms)
    : comp.terms;
  const { bonusGross } = contributionPay(
    salary,
    bonusTerms,
    comp.bonusOverride,
  );
  const checkLines = buildContribAccounts(
    jobContributions,
    personalContributions,
    salary,
    jobCheckBasis(job, pricedOn),
    ficaCapContext(limitsRecord, person.dateOfBirth, pricedYear),
    bonusGross,
  );
  // The checks paid by today, or by an ended job's last day when that is earlier.
  const paidLines = () => {
    const through = pricedOn < asOfDate ? pricedOn : asOfDate;
    const { checks, bonusPaid } = jobChecksThrough(
      { ...job, payPeriod: job.payPeriod! },
      bonusGross,
      through,
    );
    const paid = { checks, bonusGross: bonusPaid ? bonusGross : 0 };
    return withMoneyIn(checkLines, contributions, paid);
  };
  // The Projected plan puts no money in from the bank: it leaves out what is in so far.
  const contributionInputs = withBankLines(
    opts.view === "ytd" ? paidLines() : checkLines,
    opts.view === undefined ? [] : contributions,
  );
  // This year's actual paid-out bonus, if pinned on the Salary
  // Profile entry (SalaryEntry.bonusOverride).
  const paycheckInput = buildPaycheckInputForJob(job, {
    salary,
    bonusTerms,
    bonusOverride: comp.bonusOverride,
    contributionAccounts: contributionInputs,
    deductions,
    earnings: earningLinesForJob,
    taxBrackets: taxBracketInput,
    limitsMap,
    limitsRecord,
    asOfDate: pricedOn,
  });
  return {
    comp,
    salary,
    periodsPerYear,
    taxBracketInput,
    jobDeductions,
    deductions,
    earningLinesForJob,
    jobContributions,
    personalContributions,
    bonusTerms,
    contributionInputs,
    paycheckInput,
  };
}
