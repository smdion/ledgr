/**
 * What the active paycheck setup sends to each tracked account in a year, by payer and tax
 * treatment, to split a feed's single deposit (lib/pure/investments/flow-suggestions.ts).
 */
import { loadCapHousehold } from "@/server/services/contributions/caps";
import {
  capForRequestWithYearMoney,
  heldInYear,
  partYearJob,
} from "@/lib/pure/contributions/cap-request";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import { rowCoveredChecks } from "@/lib/pure/contributions/row-checks";
import {
  listActiveContributionAccounts,
  readContributionRows,
} from "@/server/data/contribution-accounts";
import { getAllPeople, listJobs } from "@/server/data/people";
import { readsOf, type Reads } from "@/server/data/request-scope";
import { isPreTaxTreatment, isTaxFree } from "@/lib/config/account-types";
import type {
  AccountContributionMix,
  ContributionMix,
} from "@/lib/pure/investments/flow-suggestions";
import type { YearPart } from "@/lib/pure/investments/planned-since";
import {
  filterActiveJobs,
  hasJobEnded,
  type JobLike,
  startedFirst,
} from "@/lib/pure/household/profiles";
import {
  addDays,
  type PayCalendarDay,
  payCalendarDay,
  payCalendarDayOf,
} from "@/lib/utils/date";
import {
  contribRemainingFraction,
  contribStepFraction,
  monthsDoneYtd,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import {
  jobChecksLeft,
  rowYearFromStart,
  rowYearLeft,
} from "@/lib/pure/paycheck/job-last-check";
import { DEFAULT_PAY_PERIODS_PER_YEAR } from "@/lib/constants";
import {
  NO_YEAR_PAY,
  contributionPay,
  resolveCompensation,
} from "@/lib/pure/household/compensation";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";
import {
  computeGroupedEmployerMatch,
  matchGroupKey,
  matchPayGroupsWithBonus,
} from "@/lib/pure/contributions/employer-match";
import { groupableMatchRow } from "@/lib/pure/contributions/groupable-match-row";
import {
  loadAndApplyContribProfile,
  type applyContribProfileRow,
} from "@/server/services/contributions/profile";
import { annualContributionWithBonus } from "@/lib/pure/contributions/contribution-rows";
import { rowPaySchedule } from "@/lib/pure/contributions/row-pay";
import { yearPlansByAccount } from "@/lib/pure/contributions/yearly-amounts-left";
import { jobBonusPayday } from "@/lib/pure/paycheck/bonus-check";
import type { Db } from "@/lib/db";

type MixRow = ReturnType<typeof applyContribProfileRow>["contribs"][number];

/** Each tracked row's employer match on its match pay, grouped as the plan matches. */
function mixMatch(
  resolved: readonly { c: MixRow; matchPay: number; annual: number }[],
  limits: Readonly<Record<string, number>>,
) {
  return computeGroupedEmployerMatch(
    // No room bound: the mix reads matchAnnual only.
    resolved.map(({ c, matchPay, annual }) =>
      groupableMatchRow(c, annual, matchPay, null),
    ),
    limits,
  );
}

/**
 * The first day a job's row brings money: its job's first day, or that of an ended job held in
 * `year` that it took over from. Null before the job's first check. An ended job with no row left
 * could have paid this account (its row moved to the new job), so it counts as taken over.
 */
function firstPayDay(
  c: MixRow,
  job: CapJob,
  allJobs: readonly (JobLike & { id: number })[],
  allRows: readonly Pick<MixRow, "jobId" | "performanceAccountId">[],
  asOf: PayCalendarDay,
  year: number,
): string | null {
  const tookOver = allJobs.filter((j) => {
    if (j.personId !== job.personId || j.isSpeculative) return false;
    if (!hasJobEnded(j, asOf) || j.endDate! < `${year}-01-01`) return false;
    const its = allRows.filter((o) => o.jobId === j.id);
    return (
      c.jobId === null ||
      its.length === 0 ||
      its.some((o) => o.performanceAccountId === c.performanceAccountId)
    );
  });
  const unpaid =
    tookOver.length === 0 &&
    job.startDate >= `${asOf.getFullYear()}-01-01` &&
    job.payPeriod !== undefined &&
    jobChecksLeft(job, job.payPeriod, asOf).paid === 0;
  return unpaid ? null : [job, ...tookOver].map((j) => j.startDate).sort()[0]!;
}

/** Whether a job's paycheck pays a row: a monthly or yearly row with no job of its own isn't. */
const paidByJob = (c: MixRow) =>
  c.jobId !== null ||
  (c.contributionMethod !== "fixed_monthly" &&
    c.contributionMethod !== "fixed_annual");

/** The first day `job` pays a row: its own first day, or for a person's own row the day after the
 *  last day of a job that started before it and overlapped it (rowPaySchedule reads one job). */
function paysFrom(
  c: MixRow,
  job: JobLike & { id: number },
  allJobs: readonly (JobLike & { id: number })[],
  asOf: PayCalendarDay,
): string {
  if (c.jobId !== null) return job.startDate;
  const handovers = allJobs
    .filter(
      (j) =>
        j.personId === job.personId &&
        !j.isSpeculative &&
        hasJobEnded(j, asOf) &&
        startedFirst(j, job) < 0,
    )
    .map((j) => addDays(j.endDate!, 1));
  return [job.startDate, ...handovers].sort().at(-1)!;
}

/** Of a row's yearly amount, the share to come after `asOf`, as Contributions' Year-end estimate has
 *  it (partYearJob, rowCoveredChecks), and one paycheck's (`step`). `onJob`: that share, and all of it from
 *  the job's first day (`planned`), on the checks of the job that pays it. */
function yearShares(
  c: MixRow,
  jobs: readonly CapJob[],
  allJobs: readonly (JobLike & { id: number })[],
  asOf: PayCalendarDay,
  row: { payPeriods: number; regularShare: number },
  latestContributionDay: string | undefined,
): { remaining: number; step: number; onJob: YearPart } {
  const { payPeriods, regularShare } = row;
  const { job } = rowPaySchedule(c, jobs);
  const engineJob = partYearJob(c, jobs, asOf.getFullYear());
  const payingJob = paidByJob(c) ? job : engineJob;
  const payer = paidByJob(c)
    ? (job ?? allJobs.find((j) => j.id === c.jobId)) // one not started yet, too
    : undefined;
  const startsOn = payer ? paysFrom(c, payer, allJobs, asOf) : null;
  const coveredOn = (schedule: typeof engineJob) =>
    rowCoveredChecks(c, schedule, asOf);
  const left = (schedule: typeof engineJob) => ({
    ...rowYearLeft(schedule, asOf, payPeriods, coveredOn(schedule)),
    monthsElapsed: monthsDoneYtd(asOf, latestContributionDay),
  });
  const engineLeft = left(engineJob);
  const whole = rowYearFromStart(
    payingJob,
    asOf,
    payPeriods,
    startsOn,
    coveredOn(payingJob),
  );
  // The bonus check's part is still to come until its payday (unknown date: like the paychecks).
  const bonusDate = job ? jobBonusPayday(job, asOf) : null;
  const share = (
    year: ReturnType<typeof left>,
    after: PayCalendarDay | null,
  ) => {
    const regular = contribRemainingFraction(c.contributionMethod, year);
    const bonusToCome = after === null || (bonusDate && bonusDate > after);
    const bonus = bonusDate === null ? regular : bonusToCome ? 1 : 0;
    return regularShare * regular + (1 - regularShare) * bonus;
  };
  return {
    remaining: share(engineLeft, asOf),
    step: contribStepFraction(c.contributionMethod, engineLeft.periods),
    onJob: {
      startsOn,
      remaining: share(left(payingJob), asOf),
      planned: share(whole, whole.eve),
    },
  };
}

/** The active profiles' capped rows that pay into a tracked account on `asOf`, with the jobs, pay
 *  and cap context they were worked out from; null when no active row names a tracked account. */
async function loadMixRows(db: Db, asOf: PayCalendarDay, reads: Reads) {
  const [allJobs, { rows: allRows }, { counting: contribs }] =
    await Promise.all([
      reads.load(listJobs),
      reads.load(readContributionRows),
      listActiveContributionAccounts(reads, asOf),
    ]);
  if (!contribs.some((c) => c.performanceAccountId != null)) return null;

  const active = await loadEffectiveSalaryProfile(db, null);
  const { contribs: effective, jobs } = await loadAndApplyContribProfile(
    db,
    null,
    contribs,
    filterActiveJobs(allJobs, asOf),
    active,
  );
  // Capped over a person's rows (a limit spans accounts), then the tracked.
  const people = await reads.load(getAllPeople);
  const capHousehold = await loadCapHousehold(
    db,
    people,
    null,
    asOf,
    asOf.getFullYear(),
    reads,
  );
  const pass = capForRequestWithYearMoney(
    effective,
    capHousehold,
    jobs,
    active,
    new Map(),
  );
  const rows = pass.rows.filter((c) => c.performanceAccountId != null);
  const yearMoney = pass.yearMoney();
  return {
    allJobs,
    allRows,
    jobs,
    active,
    capHousehold,
    rows,
    yearMoney,
  };
}

export async function loadContributionMix(
  db: Db,
  when: Date,
  /** Tracked account → the day its latest contribution actually arrived (live data). */
  contributedThrough?: ReadonlyMap<number, string>,
  /** The year an estimate fills: last year's, when its Performance is still open. */
  fillYear = when.getFullYear(),
  reads: Reads = readsOf(db),
): Promise<Map<number, AccountContributionMix>> {
  // `when`'s local day on the pay calendar: the local and UTC readers below both read it.
  const asOf = payCalendarDay(when);
  const loaded = await reads.share(`contribution-mix:${asOf.getTime()}`, () =>
    loadMixRows(db, asOf, reads),
  );
  if (!loaded) return new Map();
  const { allJobs, allRows, jobs, active, capHousehold, rows } = loaded;
  const yearPlans = yearPlansByAccount(
    rows,
    jobs,
    loaded.yearMoney,
    () => asOf,
    contributedThrough,
  );
  // The employer matches what's deferred, on the pay it came from — the
  // bonus counts for accounts taken from bonus checks (one rule).
  const bonusGroups = matchPayGroupsWithBonus(rows);
  // The day a job still has to be held to plan money: a past year's last one.
  const held =
    fillYear < asOf.getFullYear()
      ? payCalendarDayOf(`${fillYear}-12-31`)
      : asOf;

  const resolved = rows.map((c) => {
    const { periodsPerYear, job } = rowPaySchedule(c, jobs);
    const year = asOf.getFullYear(); // this year's pay, its set bonus included
    // The row's job's pay; a person's own row reads their job's (rowPaySchedule).
    const comp = job ? resolveCompensation(active, job.id, year) : null;
    const pay = comp
      ? contributionPay(comp.salary, comp.terms, comp.bonusOverride)
      : NO_YEAR_PAY;
    const salary = pay.salary;
    // The year's amount, bonus check included (annualContributionWithBonus),
    // and the share of it the regular paychecks carry. A row whose job has
    // ended plans $0, a set amount too, as on Contributions (addEndedJobLines).
    const ended = allJobs.some((j) => j.id === c.jobId && hasJobEnded(j, held));
    const annual = ended
      ? 0
      : annualContributionWithBonus(c, pay, periodsPerYear);
    const regular = annualContributionWithBonus(c, { salary }, periodsPerYear);
    const regularShare = annual > 0 ? regular / annual : 1;
    const matchPay =
      salary + (bonusGroups.has(matchGroupKey(c)) ? pay.bonusGross : 0);
    const payPeriods = periodsPerYear || DEFAULT_PAY_PERIODS_PER_YEAR;
    return {
      c,
      job,
      ended,
      matchPay,
      annual,
      from:
        job && paidByJob(c)
          ? firstPayDay(c, job, allJobs, allRows, asOf, fillYear)
          : undefined,
      regularShare,
      ...yearShares(
        c,
        jobs,
        allJobs,
        asOf,
        { payPeriods, regularShare },
        contributedThrough?.get(c.performanceAccountId!),
      ),
    };
  });

  // An ended job matches nothing more, a flat yearly amount included.
  const match = mixMatch(
    resolved.filter((r) => !r.ended),
    capHousehold.limits,
  );

  const empty = (): ContributionMix => ({
    employeePreTax: 0,
    employeeRoth: 0,
    employeeOther: 0,
    employer: 0,
    employerRoth: 0,
  });
  const add = (
    mix: ContributionMix,
    { c, annual, from }: (typeof resolved)[number],
  ) => {
    if (isTaxFree(c.taxTreatment)) mix.employeeRoth += annual;
    else if (isPreTaxTreatment(c.taxTreatment)) mix.employeePreTax += annual;
    else mix.employeeOther += annual;
    const m = match.get(c.id);
    const employer = m?.matchAnnual ?? 0;
    mix.employer += employer;
    if (m && isTaxFree(m.employerMatchTaxTreatment))
      mix.employerRoth += m.matchAnnual;
    if (from === undefined) return;
    mix.jobParts = [
      ...(mix.jobParts ?? []),
      { from, employee: annual, employer },
    ];
  };
  const out = new Map<number, AccountContributionMix>();
  for (const r of resolved) {
    const { c, job, annual, regularShare, step } = r;
    const account: AccountContributionMix = out.get(
      c.performanceAccountId!,
    ) ?? {
      ...empty(),
      byPerson: new Map(),
      remainingThisYear: 0,
      yearPlans: yearPlans.get(c.performanceAccountId!) ?? [],
      yearParts: [],
      perContribution: 0,
      paidThisYear: false,
    };
    add(account, r);
    const payer = allJobs.find((j) => j.id === c.jobId);
    account.paidThisYear ||= !payer || heldInYear(payer, asOf.getFullYear());
    const withMatch = annual + (match.get(c.id)?.matchAnnual ?? 0);
    account.yearParts.push({
      startsOn: r.onJob.startsOn,
      remaining: withMatch * r.onJob.remaining,
      planned: withMatch * r.onJob.planned,
    });
    account.remainingThisYear += withMatch * r.remaining;
    // A paycheck's worth is the regular paychecks' part.
    account.perContribution += withMatch * regularShare * step;
    // Whose paycheck it is: the contribution's person, else its job's.
    const person = c.personId ?? job?.personId ?? null;
    if (person !== null) {
      const own = account.byPerson.get(person) ?? empty();
      add(own, r);
      account.byPerson.set(person, own);
    }
    out.set(c.performanceAccountId!, account);
  }
  return out;
}
