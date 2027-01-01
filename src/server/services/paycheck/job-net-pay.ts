import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { loadKnownYear } from "@/server/services/contributions/known-year";
import { capForRequest } from "@/lib/pure/contributions/cap-request";
import { listPaycheckEarnings } from "@/server/data/paycheck-earnings";
import { getAllPeople, listJobs } from "@/server/data/people";
import { loadPaycheckTaxRows } from "@/server/data/tax-tables";
import { listActiveContributionAccounts } from "@/server/data/contribution-accounts";
import { contributionsByType } from "@/lib/pure/accounts/tax-buckets/unknown-type-rows";
import { jobContributionsByType } from "@/server/services/contributions/unknown-type-notes";
import { jobReadNotes } from "@/server/services/contributions/active-field-notes";
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import { readContributionActiveFields } from "@/lib/db/stored-active-fields";
import { calculatePaycheck } from "@/lib/pure/paycheck/per-check";
import {
  mergeSalaryProfileJobFields,
  resolveCompensation,
  contributionPay,
} from "@/lib/pure/household/compensation";
import {
  buildPaycheckInputForJob,
  jobCheckBasis,
} from "@/lib/pure/paycheck/paycheck-input";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import {
  fetchContributionProfile,
  applyContribActiveFields,
  applyDeductionActiveFields,
} from "@/server/services/contributions/profile";
import { refuseContributionProblems } from "@/server/services/stored-values/profile-problems";
import { buildContribAccounts } from "@/lib/pure/contributions/paycheck-accounts";
import { toNumber } from "@/lib/utils/numbers";
import { buildBracketInput } from "@/lib/pure/paycheck/withholding";
import type { DeductionLine } from "@/lib/pure/paycheck/paycheck.types";
import { NET_PAY_REFUSALS } from "@/lib/config/pay-refusals";
import {
  readWithholdingTables,
  resolvePaycheckTaxParams,
} from "@/lib/pure/tax/resolve-tax-params";
import { ficaCapContext } from "@/lib/pure/contributions/irs-limits";
import {
  deductionLine,
  jobEarningLines,
} from "@/lib/pure/paycheck/paycheck-lines";
import type { DbOrTx } from "@/lib/db";
import {
  readsOf,
  type Reads,
  type RequestScope,
} from "@/server/data/request-scope";

export type JobNetPay = {
  netPayPerCheck: number;
  /** What the figure leaves out: an unknown-type account's deduction, or an entry this version
   *  can't read. */
  leftOut: string[];
};

export type ShownNetPay =
  { perCheck: number; missing: null } | { perCheck: null; missing: string };

/** A job's net pay per check today, worked out once a request, or why it is missing: no figure, or
 *  one that leaves out an unknown-type account's deduction or an entry this version can't read. */
export function shownNetPay(
  scope: RequestScope,
  jobId: number,
): Promise<ShownNetPay> {
  return scope.share(`shown-net-pay:${jobId}:${scope.today}`, async () => {
    const pay = await computeJobNetPayPerCheck(
      scope.db,
      jobId,
      scope.asOf,
      scope,
    );
    if ("refusal" in pay) return { perCheck: null, missing: pay.refusal };
    if (pay.leftOut.length > 0)
      return { perCheck: null, missing: pay.leftOut.join(" ") };
    return { perCheck: pay.netPayPerCheck, missing: null };
  });
}

/** A job's net pay per check from live data (no What-If): salary, schedule and W-4 from the active
 *  Salary Profile, deductions from the active Contribution Profile; or why there is none. */
export async function computeJobNetPayPerCheck(
  db: DbOrTx,
  jobId: number,
  asOfDate: Date,
  reads: Reads = readsOf(db),
): Promise<JobNetPay | { refusal: string }> {
  const [job] = await db
    .select()
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  if (!job)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Job not found",
    });

  const [taxRows, rawJobDeductions, { counting }, [jobPerson], allJobs] =
    await Promise.all([
      loadPaycheckTaxRows(db),
      db
        .select()
        .from(schema.paycheckDeductions)
        .where(eq(schema.paycheckDeductions.jobId, jobId)),
      listActiveContributionAccounts(reads, asOfDate),
      db
        .select({ dateOfBirth: schema.people.dateOfBirth })
        .from(schema.people)
        .where(eq(schema.people.id, job.personId)),
      reads.load(listJobs),
    ]);
  const rawJobContribs = counting.filter((c) => c.jobId === jobId);
  const rawPersonalContribs = counting.filter(
    (c) => c.jobId === null && c.personId === job.personId,
  );
  const householdAccounts = contributionsByType(counting);

  // The Paycheck page's default year: the as-of year's tables.
  const resolvedTax = resolvePaycheckTaxParams(taxRows, asOfDate.getFullYear());
  const { tables: allBrackets } = readWithholdingTables(
    taxRows.withholdingBrackets.filter(
      (b) => b.taxYear === resolvedTax.sectionYears.withholding,
    ),
  );

  // Accounts carry no contribution value: the active Contribution Profile's.
  const contribProfile = await fetchContributionProfile(db, null);
  const contribActiveFieldsRoot = contribProfile
    ? readContributionActiveFields(
        contribProfile.contributionActiveFields,
        contribProfile.id,
      )
    : { contributionAccounts: {}, deductions: {} };
  const accountActiveFields = contribActiveFieldsRoot.contributionAccounts;
  const byType = await jobContributionsByType(db, {
    job: rawJobContribs,
    personal: rawPersonalContribs,
  });
  const jobContribs = applyContribActiveFields(byType.job, accountActiveFields);
  const personalContribs = applyContribActiveFields(
    byType.personal,
    accountActiveFields,
  );
  await refuseContributionProblems(db, contribProfile, [
    ...jobContribs,
    ...personalContribs,
  ]);
  const jobDeductions = applyDeductionActiveFields(
    rawJobDeductions,
    contribActiveFieldsRoot.deductions,
  );
  const read = await jobReadNotes(db, contribProfile, {
    reads,
    asOf: asOfDate,
  });

  // Job tax-inputs (filing status, withholding, schedule) come from the job's entry in the
  // globally-ACTIVE Salary Profile: the same "recorded fact" resolution as salary itself.
  const salaryProfileActiveMap = await loadEffectiveSalaryProfile(db, null);
  const salaryEntry = salaryProfileActiveMap.get(job.id);
  const year = asOfDate.getFullYear();
  const comp = resolveCompensation(salaryProfileActiveMap, job.id, year);
  if (!salaryEntry || !comp) return { refusal: NET_PAY_REFUSALS.noSalaryEntry };
  const resolvedJob = mergeSalaryProfileJobFields(
    [job],
    salaryProfileActiveMap,
  )[0]!;

  const limitsRecord: Record<string, number> = resolvedTax.limits;
  const limitsMap = new Map<string, number>(Object.entries(limitsRecord));

  const bracketRow = allBrackets.find(
    (b) =>
      b.filingStatus === salaryEntry.w4FilingStatus &&
      b.w4Checkbox === salaryEntry.w4Box2cChecked,
  );
  if (!bracketRow)
    return { refusal: NET_PAY_REFUSALS.noBrackets(job.employerName) };

  const { salary: currentSalary, terms: bonusTerms } = comp;
  const basis = jobCheckBasis(resolvedJob, asOfDate);
  const taxBrackets = buildBracketInput(bracketRow, limitsMap);

  const deductions: DeductionLine[] = jobDeductions.map((d) =>
    deductionLine(d, toNumber(String(d.amountPerPeriod))),
  );
  const earnings = jobEarningLines(
    await listPaycheckEarnings(db),
    job.id,
    salaryEntry,
  );

  // A person's IRS limit spans all their accounts: cap the household's
  // rows, then take this job's and this person's.
  const capped = new Map(
    capForRequest(
      applyContribActiveFields(householdAccounts.known, accountActiveFields),
      await loadCapHousehold(db, await getAllPeople(db), null, asOfDate),
      mergeSalaryProfileJobFields(allJobs, salaryProfileActiveMap),
      salaryProfileActiveMap,
      new Map(),
      await loadKnownYear(db, asOfDate, reads),
    ).map((c) => [c.id, c]),
  );
  const cappedRows = <T extends { id: number }>(rows: T[]) =>
    rows.map((c) => capped.get(c.id)!);
  const contribAccounts = buildContribAccounts(
    cappedRows(jobContribs),
    cappedRows(personalContribs.filter((c) => c.ownership !== "joint")),
    currentSalary,
    basis,
    ficaCapContext(limitsRecord, jobPerson?.dateOfBirth ?? null, year),
    contributionPay(currentSalary, bonusTerms, comp.bonusOverride).bonusGross,
  );

  // This year's bonus is the set one when there is one. resolvedJob (Salary-Profile-merged)
  // keeps pay schedule and W-4 in step with the contributions/deductions resolved here.
  const paycheckInput = buildPaycheckInputForJob(resolvedJob, {
    salary: currentSalary,
    bonusTerms,
    bonusOverride: comp.bonusOverride,
    contributionAccounts: contribAccounts,
    deductions,
    earnings,
    taxBrackets,
    limitsMap,
    limitsRecord,
    asOfDate,
  });

  const paycheck = calculatePaycheck(paycheckInput);
  return {
    netPayPerCheck: Math.round(paycheck.netPay * 100) / 100,
    leftOut: [...byType.notes, ...read],
  };
}
