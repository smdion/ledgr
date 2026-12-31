/**
 * What the active paycheck setup sends to each tracked account in a year, by payer and tax
 * treatment, to split a feed's single deposit (lib/pure/investments/flow-suggestions.ts).
 */
import { loadCapHousehold } from "@/server/services/contributions/cap-household";
import { capForRequestWithYearMoney } from "@/lib/pure/contributions/cap-request";
import { heldInYear, partYearJob } from "@/lib/pure/contributions/job-in-year";
import type { CapJob } from "@/lib/pure/contributions/job-year-pay";
import {
  employerSpread,
  rowCoveredChecks,
  sharesBySide,
} from "@/lib/pure/contributions/row-checks";
import type { AccountMoney } from "@/lib/pure/contributions/account-money-shares";
import { listActiveContributionAccounts } from "@/server/data/contribution-accounts";
import { getAllPeople, listJobs } from "@/server/data/people";
import { readsOf, type Reads } from "@/server/data/request-scope";
import {
  getDisplayConfig,
  isPreTaxTreatment,
  isTaxFree,
} from "@/lib/config/account-types";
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
  applyContribProfileRow,
  fetchContributionProfile,
} from "@/server/services/contributions/profile";
import { refuseContributionProblems } from "@/server/services/stored-values/profile-problems";
import { annualContributionWithBonus } from "@/lib/pure/contributions/contribution-rows";
import { rowPaySchedule } from "@/lib/pure/contributions/row-pay";
import { yearPlansByAccount } from "@/lib/pure/contributions/yearly-amounts-left";
import { jobBonusPayday } from "@/lib/pure/paycheck/bonus-check";
import type { DbOrTx } from "@/lib/db";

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

/** Of a row's yearly amounts, the shares to come after `asOf`, as Contributions' Year-end estimate has
 *  them (partYearJob, rowCoveredChecks), and one paycheck's (`step`). `onJob`: those shares, and all of
 *  it from the job's first day (`planned`), on the checks of the job that pays it. */
function yearShares(
  c: MixRow,
  jobs: readonly CapJob[],
  allJobs: readonly (JobLike & { id: number })[],
  asOf: PayCalendarDay,
  row: { payPeriods: number; regularShare: number },
  latestContributionDay: string | undefined,
): {
  remaining: AccountMoney;
  step: AccountMoney;
  onJob: Pick<YearPart, "startsOn" | "remaining" | "planned">;
} {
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
  const shares = (
    schedule: typeof engineJob,
    year: ReturnType<typeof left>,
    after: PayCalendarDay | null,
  ): AccountMoney => {
    const regular = contribRemainingFraction(c.contributionMethod, year);
    const bonusToCome = after === null || (bonusDate && bonusDate > after);
    const bonus = bonusDate === null ? regular : bonusToCome ? 1 : 0;
    const onChecks = sharesBySide(regular, employerSpread(c, schedule, asOf));
    const withBonus = (share: number) =>
      regularShare * share + (1 - regularShare) * bonus;
    return {
      contributions: withBonus(onChecks.contributions),
      employerMatch: withBonus(onChecks.employerMatch),
    };
  };
  return {
    remaining: shares(engineJob, engineLeft, asOf),
    step: sharesBySide(
      contribStepFraction(c.contributionMethod, engineLeft.periods),
      employerSpread(c, engineJob, asOf),
    ),
    onJob: {
      startsOn,
      remaining: shares(payingJob, left(payingJob), asOf),
      planned: shares(payingJob, whole, whole.eve),
    },
  };
}

// The active profiles are the same whatever the day, so a request that asks for several days' plans
// (loadPlansOn) reads them once.
const activeSalaries = (db: DbOrTx) => loadEffectiveSalaryProfile(db, null);
const activeContributionProfile = (db: DbOrTx) =>
  fetchContributionProfile(db, null);

/** The active profiles' capped rows on `asOf`, with the jobs, pay and cap context they were worked
 *  out from; null when there are none. */
async function loadMixRows(db: DbOrTx, asOf: PayCalendarDay, reads: Reads) {
  const [allJobs, { counting: contribs }] = await Promise.all([
    reads.load(listJobs),
    listActiveContributionAccounts(reads, asOf),
  ]);
  if (contribs.length === 0) return null;

  const active = await reads.load(activeSalaries);
  const profile = await reads.load(activeContributionProfile);
  const { contribs: effective, jobs } = applyContribProfileRow(
    profile,
    contribs,
    filterActiveJobs(allJobs, asOf),
    active,
  );
  await refuseContributionProblems(db, profile, effective);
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
  const { rows } = pass;
  const yearMoney = pass.yearMoney();
  return { allJobs, jobs, active, capHousehold, rows, yearMoney };
}

/** The year's plan on a day: each tracked account's mix, and every contribution's part, those
 *  linked to no tracked account included. */
type YearPlanOnDay = {
  accounts: Map<number, AccountContributionMix>;
  parts: YearPart[];
};

/** loadYearPlan's accounts alone. */
export async function loadContributionMix(
  ...args: Parameters<typeof loadYearPlan>
): Promise<YearPlanOnDay["accounts"]> {
  return (await loadYearPlan(...args)).accounts;
}

export async function loadYearPlan(
  db: DbOrTx,
  when: Date,
  /** Tracked account → the day its latest contribution actually arrived (live data). */
  contributedThrough?: ReadonlyMap<number, string>,
  /** The year an estimate fills: last year's, when its Performance is still open. */
  fillYear = when.getFullYear(),
  reads: Reads = readsOf(db),
): Promise<YearPlanOnDay> {
  // `when`'s local day on the pay calendar: the local and UTC readers below both read it.
  const asOf = payCalendarDay(when);
  const loaded = await reads.share(`contribution-mix:${asOf.getTime()}`, () =>
    loadMixRows(db, asOf, reads),
  );
  if (!loaded) return { accounts: new Map(), parts: [] };
  const { allJobs, jobs, active, capHousehold, rows } = loaded;
  const yearPlans = yearPlansByAccount(
    rows,
    jobs,
    loaded.yearMoney,
    asOf,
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
    // ended plans $0, a set amount too, as on Contributions (addPastMoneyLines).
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
      regularShare,
      ...yearShares(
        c,
        jobs,
        allJobs,
        asOf,
        { payPeriods, regularShare },
        c.performanceAccountId === null
          ? undefined
          : contributedThrough?.get(c.performanceAccountId),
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
    { c, annual }: (typeof resolved)[number],
  ) => {
    if (isTaxFree(c.taxTreatment)) mix.employeeRoth += annual;
    else if (isPreTaxTreatment(c.taxTreatment)) mix.employeePreTax += annual;
    else mix.employeeOther += annual;
    const m = match.get(c.id);
    mix.employer += m?.matchAnnual ?? 0;
    if (m && isTaxFree(m.employerMatchTaxTreatment))
      mix.employerRoth += m.matchAnnual;
  };
  const out = new Map<number, AccountContributionMix>();
  const parts: YearPart[] = [];
  for (const r of resolved) {
    const { c, job, annual, regularShare, step } = r;
    // Whose paycheck it is: the contribution's person, else its job's.
    const person = c.personId ?? job?.personId ?? null;
    const employerMatch = match.get(c.id)?.matchAnnual ?? 0;
    const accountId = c.performanceAccountId;
    const payer = allJobs.find((j) => j.id === c.jobId);
    const paidThisYear = !payer || heldInYear(payer, asOf.getFullYear());
    parts.push({
      contribId: c.id,
      performanceAccountId: accountId,
      accountType: c.accountType,
      personId: person,
      onceAYear: c.contributionMethod === "fixed_annual",
      hasMatch:
        c.employerMatchType !== "none" &&
        getDisplayConfig(c.accountType, c.subType).employerContribKind ===
          "match" &&
        paidThisYear,
      yearly: { contributions: annual, employerMatch },
      ...r.onJob,
    });
    if (accountId === null) continue;
    const account: AccountContributionMix = out.get(accountId) ?? {
      ...empty(),
      byPerson: new Map(),
      remainingThisYear: 0,
      yearPlans: yearPlans.get(accountId) ?? [],
      perContribution: 0,
      paidThisYear: false,
    };
    add(account, r);
    account.paidThisYear ||= paidThisYear;
    const withMatch = (share: AccountMoney) =>
      annual * share.contributions + employerMatch * share.employerMatch;
    account.remainingThisYear += withMatch(r.remaining);
    // A paycheck's worth is the regular paychecks' part.
    account.perContribution += withMatch(step) * regularShare;
    if (person !== null) {
      const own = account.byPerson.get(person) ?? empty();
      add(own, r);
      account.byPerson.set(person, own);
    }
    out.set(accountId, account);
  }
  return { accounts: out, parts };
}
