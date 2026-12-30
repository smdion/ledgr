/** What a once-a-year amount still has to bring this year. Nothing says which deposit was it, so it
 *  is read off its account: the year's plan, less what is in and what the scheduled ones still bring. */
import { DEFAULT_PAY_PERIODS_PER_YEAR } from "@/lib/constants";
import {
  contribRemainingFraction,
  monthsDoneYtd,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { jobBonusPayday } from "@/lib/pure/paycheck/bonus-check";
import { jobCheckShare } from "@/lib/pure/paycheck/job-last-check";
import type { PayCalendarDay } from "@/lib/utils/date";
import { safeDivide, sumBy } from "@/lib/utils/math";
import type { AccountMoney } from "./account-money-shares";
import { dayOf, partYearJob, yearLeft } from "./job-in-year";
import type { CapJob } from "./job-year-pay";
import { employerSpread, rowCoveredChecks, sharesBySide } from "./row-checks";
import { rowPaySchedule } from "./row-pay";
import type { RowYearMoney } from "./year-money";

/** One contribution's money this tax year (`planned`), and the part its schedule still brings after
 *  the day its account's money so far runs to. */
export type YearPlan = {
  contribId: number;
  onceAYear: boolean;
  /** That part as shares of a whole year's amounts (scheduleLeft's `ofYear`). */
  remaining: AccountMoney;
  planned: AccountMoney;
  scheduled: AccountMoney;
};

type ScheduledRow = Parameters<typeof yearLeft>[0] &
  Parameters<typeof employerSpread>[0] & { contributionMethod: string };

type Row = ScheduledRow & {
  id: number;
  isActive: boolean;
  performanceAccountId: number | null;
};

/** What a row's schedule still brings after `asOf`: `ofYear`, the shares of a whole year's amounts
 *  (contribRemainingFraction, employerSpread); `regular`, of the money its job's checks bring this year; `bonus`, of
 *  its bonus check's money. `moneyThrough`: the day its account's latest contribution arrived. */
export function scheduleLeft(
  row: ScheduledRow,
  jobs: readonly CapJob[],
  asOf: PayCalendarDay,
  moneyThrough?: string,
) {
  const { periodsPerYear } = rowPaySchedule(row, jobs);
  const ofYear = contribRemainingFraction(row.contributionMethod, {
    ...yearLeft(
      row,
      jobs,
      asOf,
      periodsPerYear || DEFAULT_PAY_PERIODS_PER_YEAR,
    ),
    monthsElapsed: monthsDoneYtd(asOf, moneyThrough),
  });
  // Its money covers the checks its job pays this year; `ofYear` is of a whole year's.
  const job = partYearJob(row, jobs, asOf.getFullYear());
  const covered = rowCoveredChecks(row, job, asOf);
  const yearShare = job?.payPeriod
    ? jobCheckShare(job, job.payPeriod, asOf, { covered }).share
    : 1;
  const regular = safeDivide(ofYear, yearShare, 0);
  // The bonus check's part is to come until its payday (unknown date: like the paychecks).
  const bonusDate = job ? jobBonusPayday(job, asOf) : null;
  return {
    ofYear: sharesBySide(ofYear, employerSpread(row, job, asOf)),
    regular,
    bonus: bonusDate ? Number(bonusDate > asOf) : regular,
  };
}

/** Each tracked account's contributions as YearPlans on `asOf`, the day its money so far runs to. A
 *  row of a job that isn't active plans nothing more, so it has none. */
export function yearPlansByAccount(
  rows: readonly Row[],
  activeJobs: readonly CapJob[],
  yearMoney: ReadonlyMap<
    number,
    Pick<RowYearMoney, "employee" | "bonus" | "match" | "matchOnBonus">
  >,
  asOf: PayCalendarDay,
  contributedThrough?: ReadonlyMap<number, string>,
): Map<number, YearPlan[]> {
  const plans = new Map<number, YearPlan[]>();
  for (const row of rows) {
    const accountId = row.performanceAccountId;
    const money = yearMoney.get(row.id);
    if (!row.isActive || accountId === null || !money) continue;
    if (row.jobId !== null && !activeJobs.some((j) => j.id === row.jobId))
      continue;
    const left = scheduleLeft(
      row,
      activeJobs,
      asOf,
      contributedThrough?.get(accountId),
    );
    const scheduled = (all: number, onBonus: number) =>
      (all - onBonus) * left.regular + onBonus * left.bonus;
    const mine = plans.get(accountId) ?? [];
    mine.push({
      contribId: row.id,
      onceAYear: row.contributionMethod === "fixed_annual",
      remaining: left.ofYear,
      planned: { contributions: money.employee, employerMatch: money.match },
      scheduled: {
        contributions: scheduled(money.employee, money.bonus),
        employerMatch: scheduled(money.match, money.matchOnBonus),
      },
    });
    plans.set(accountId, mine);
  }
  return plans;
}

/** Of one account's once-a-year amounts, what isn't in yet given its money so far (`soFar`), by
 *  contribution: from $0 to the whole amount. Two share it by their size. `day`: the day its money
 *  runs to. On Dec 31 nothing is still to come, so an ended year is its money so far. With nothing
 *  recorded (`isRecorded`, hasRecordedMoney) that money is the plan's own estimate, which holds no
 *  once-a-year amount: the year is still the plan. */
export function yearlyAmountsLeft(
  plans: readonly YearPlan[],
  soFar: AccountMoney,
  { day, isRecorded }: { day: string | PayCalendarDay; isRecorded: boolean },
): Map<number, AccountMoney> {
  const yearly = plans.filter((p) => p.onceAYear);
  const isYearOver = dayOf(day).endsWith("-12-31") && isRecorded;
  const shareLeft = (side: keyof AccountMoney) => {
    if (isYearOver) return 0;
    const amount = sumBy(yearly, (p) => p.planned[side]);
    const missing =
      sumBy(plans, (p) => p.planned[side] - p.scheduled[side]) - soFar[side];
    return safeDivide(Math.min(amount, Math.max(0, missing)), amount, 0);
  };
  const contributions = shareLeft("contributions");
  const employerMatch = shareLeft("employerMatch");
  return new Map(
    yearly.map((p) => [
      p.contribId,
      {
        contributions: p.planned.contributions * contributions,
        employerMatch: p.planned.employerMatch * employerMatch,
      },
    ]),
  );
}
