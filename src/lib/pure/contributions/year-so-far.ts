/** What is in so far this tax year, as the limits count it, and what each contribution's plan still
 *  brings: the cap pass's `soFar`. */
import {
  categoriesWithIrsLimit,
  getAccountTypeConfig,
  getLimitGroup,
} from "@/lib/config/account-types";
import { hasJobEnded } from "@/lib/pure/household/profiles";
import type { PayCalendarDay } from "@/lib/utils/date";
import { safeDivide } from "@/lib/utils/math";
import { toNumber } from "@/lib/utils/numbers";
import {
  type AccountMoney,
  addMoney,
  hasRecordedMoney,
  NOTHING,
} from "./account-money-shares";
import { enteredFor, type JobAfterTax } from "./after-tax-room";
import { additionsKeys } from "./annual-additions";
import type { AccountOnLimit, CapPassRow, YearSoFar } from "./cap-pass";
import { dayOf } from "./job-in-year";
import type { CapJob, JobYearPay } from "./job-year-pay";
import { NOT_RECORDED } from "./money-so-far";
import { switchedOffRows } from "./switched-off-rows";
import type { RowSoFar, RowYearMoney } from "./year-money";
import {
  scheduleLeft,
  type YearPlan,
  yearlyAmountsLeft,
} from "./yearly-amounts-left";
import { type KnownMoney, splitYtdActuals } from "./ytd-actuals";

/** Last year's money put in this year, as stored on a row. */
type PriorYearMoney = {
  priorYearContribAmount?: string | number | null;
  priorYearContribYear?: number | null;
};

/** What is known of the year's money, everyone's whoever looks (loadKnownYear). */
export type KnownYear = KnownMoney & {
  /** The year is over, so a once-a-year amount brings nothing more (yearlyAmountsLeft). */
  hasEnded: boolean;
  /** The day each account's latest contribution arrived. */
  contributedThrough: ReadonlyMap<number, string>;
  /** Every contribution account, inactive ones too, and the active ones left out. */
  everyRow: readonly (AccountOnLimit & PriorYearMoney)[];
  leftOut: readonly { id: number }[];
};

type Job = CapJob & Partial<JobAfterTax>;

/** Money in this year that isn't this year's employee money under the limit, off each row's
 *  recorded money: after-tax 401(k) money entered on its job, and an IRA's or HSA's for last year. */
function outsideLimit(
  rows: readonly (AccountOnLimit & PriorYearMoney)[],
  jobs: readonly Job[],
  taxYear: number,
  recordedIn: (row: AccountOnLimit) => number,
) {
  const outside = new Map<number, number>();
  const take = (row: AccountOnLimit, amount: number) => {
    const taken = Math.min(amount, Math.max(0, recordedIn(row)));
    outside.set(row.id, taken);
    return amount - taken;
  };
  for (const row of rows) {
    const type = categoriesWithIrsLimit().find((c) => c === row.accountType);
    const forLastYear =
      type &&
      getAccountTypeConfig(type).supportsPriorYearContrib &&
      row.priorYearContribYear === taxYear - 1;
    if (forLastYear) take(row, toNumber(row.priorYearContribAmount));
  }
  for (const job of jobs) {
    let left = enteredFor(job, taxYear);
    if (left === null) continue;
    for (const row of rows)
      if (row.jobId === job.id && additionsKeys(row.accountType))
        left = take(row, left);
  }
  return (id: number) => outside.get(id) ?? 0;
}

/**
 * Each limited row's money in and what its plan still brings after `day`, and the money in accounts
 * whose contributions are off. A row whose money isn't known is left out. `jobs`: the pass's, held
 * in the tax year, with their pay; `plan`: each row's year as configured.
 */
export function yearSoFar(
  rows: readonly (CapPassRow & PriorYearMoney)[],
  allJobs: readonly Job[],
  { jobs, jobPay }: { jobs: readonly Job[]; jobPay: readonly JobYearPay[] },
  day: PayCalendarDay,
  known: KnownYear,
  plan: ReadonlyMap<number, RowYearMoney>,
): YearSoFar {
  const taxYear = day.getFullYear();
  const { accounts, contributedThrough, everyRow, leftOut } = known;
  const on = new Set([...rows, ...leftOut].map((r) => r.id));
  const off = switchedOffRows(everyRow, on, allJobs, taxYear).filter((r) =>
    getLimitGroup(r.accountType),
  );
  const splitRows = rows.map((r) => ({
    ...r,
    contributionMethod: r.contributionMethod ?? "percent_of_salary",
    isActive: true,
  }));
  const { soFar } = splitYtdActuals(splitRows, off, jobs, jobPay, day, known);
  const accountOf = ({ performanceAccountId: id }: AccountOnLimit) =>
    id === null ? undefined : accounts.get(id);
  /** The part of a row's money that is recorded, not estimated: an estimate holds the plan's alone. */
  const recordedIn = (row: AccountOnLimit) => {
    const money = (soFar.get(row.id) ?? NOTHING).contributions;
    const account = accountOf(row);
    if (!account) return 0;
    const all = account.money.contributions;
    const share = safeDivide(all - account.estimated.contributions, all, 0);
    return money * Math.min(1, Math.max(0, share));
  };
  const outside = outsideLimit([...rows, ...off], jobs, taxYear, recordedIn);
  const moneyIn = (row: AccountOnLimit): AccountMoney => {
    const money = soFar.get(row.id) ?? NOTHING;
    return {
      contributions: Math.max(0, money.contributions - outside(row.id)),
      employerMatch: Math.max(0, money.employerMatch),
    };
  };
  /** Its account has a record this year (a recorded $0 is none in), and the money isn't "Not
   *  recorded": a once-a-year amount nothing says is in. */
  const isKnown = (row: CapPassRow) =>
    (row.performanceAccountId === null ||
      accounts.has(row.performanceAccountId)) &&
    (soFar.get(row.id) ?? NOT_RECORDED).known !== "notRecorded";
  const limited = splitRows.filter(
    (r) => getLimitGroup(r.accountType) && isKnown(r),
  );
  const jobOf = (row: CapPassRow) => jobs.find((j) => j.id === row.jobId);
  /** The shares of a row's plan its schedule still brings: none of a job that has ended, and all of
   *  one that hasn't started. */
  const leftOf = (row: (typeof limited)[number]) => {
    const job = jobOf(row);
    if (job && hasJobEnded(job, day)) return { regular: 0, bonus: 0 };
    if (job && dayOf(job.startDate) > dayOf(day))
      return { regular: 1, bonus: 1 };
    const accountId = row.performanceAccountId;
    const through =
      accountId === null ? undefined : contributedThrough.get(accountId);
    return scheduleLeft(row, jobs, day, through);
  };
  /** A yearly amount no day says is in; an ended job's brings nothing more. */
  const isYearly = (row: (typeof limited)[number]) => {
    const job = jobOf(row);
    const goesOn = !job || !hasJobEnded(job, day);
    return row.contributionMethod === "fixed_annual" && goesOn;
  };
  const planOf = (row: (typeof limited)[number]): YearPlan => {
    const { employee, match } = plan.get(row.id)!;
    const planned = { contributions: employee, employerMatch: match };
    const { regular } = leftOf(row);
    return {
      contribId: row.id,
      onceAYear: isYearly(row),
      remaining: NOTHING,
      planned,
      scheduled: {
        contributions: employee * regular,
        employerMatch: match * regular,
      },
    };
  };
  const byRow = new Map(
    limited.map((row): [number, RowSoFar] => {
      const inSoFar = { moneyIn: moneyIn(row), onceAYear: isYearly(row) };
      if (!inSoFar.onceAYear) {
        const { regular, bonus } = leftOf(row);
        const left = { contributions: regular, employerMatch: regular };
        return [row.id, { ...inSoFar, left, bonusLeft: bonus }];
      }
      // A once-a-year amount has no schedule: what its account's money leaves of it.
      const together = limited.filter(
        (r) =>
          r.id === row.id ||
          (row.performanceAccountId !== null &&
            r.performanceAccountId === row.performanceAccountId),
      );
      const { planned } = planOf(row);
      const account = accountOf(row);
      const missing = yearlyAmountsLeft(
        together.map(planOf),
        together.map(moneyIn).reduce(addMoney, NOTHING),
        {
          hasEnded: known.hasEnded,
          isRecorded: account !== undefined && hasRecordedMoney(account),
        },
      ).get(row.id)!;
      const share = (side: keyof AccountMoney) =>
        safeDivide(missing[side], planned[side], 1);
      const left = {
        contributions: share("contributions"),
        employerMatch: share("employerMatch"),
      };
      return [row.id, { ...inSoFar, left, bonusLeft: share("contributions") }];
    }),
  );
  const offAtJob = everyRow.filter(
    (r) => !on.has(r.id) && jobs.some((j) => j.id === r.jobId),
  );
  return {
    byRow,
    unplanned: new Set(offAtJob.flatMap((r) => r.performanceAccountId ?? [])),
    switchedOff: off.map((r) => ({
      ...r,
      personId: r.paidBy,
      moneyIn: moneyIn(r),
    })),
  };
}
