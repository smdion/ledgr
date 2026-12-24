/** Months with 3 biweekly paydays instead of 2, walked from `anchorPayDate`
 *  (a known real payday), and whether that extra check stays budget income. */
import { MS_PER_DAY } from "../../constants";
import { utcDayOf } from "../../utils/date";
import { alignPaydayOnOrAfter } from "./pay-periods-in-year";
import type { PaycheckInput } from "./paycheck.types";

/** A job's own days, `YYYY-MM-DD`: its start through its last day entered (null: no bound).
 *  A payday counts only inside them, as the paycheck's year schedule counts. */
export type JobDays = { startDate: string | null; endDate: string | null };

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** The names of `asOfDate`'s year's months where the job is paid 3 times (biweekly only). */
export function findExtraPaycheckMonths(
  input: Pick<
    PaycheckInput,
    "asOfDate" | "payPeriod" | "anchorPayDate" | "startDate" | "endDate"
  >,
): string[] {
  const { asOfDate, payPeriod, anchorPayDate, startDate, endDate } = input;
  const from = `${asOfDate.getFullYear()}-01-01`;
  const job = {
    startDate: startDate ? utcDayOf(startDate) : null,
    endDate: endDate ? utcDayOf(endDate) : null,
  };
  const keys = getExtraPaycheckMonthKeys(
    anchorPayDate,
    payPeriod,
    from,
    12,
    job,
  );
  return keys.map((key) => monthNames[Number(key.slice(5, 7)) - 1]!);
}

/**
 * `YYYY-MM-01` keys of the months in [fromMonth, fromMonth + horizonMonths) where `job` is
 * paid 3 times (biweekly only), its paydays walked 14 days apart from `anchorPayDate`.
 * `fromMonth` is a household month key (`monthKey`).
 */
export function getExtraPaycheckMonthKeys(
  anchorPayDate: Date,
  payPeriod: string,
  fromMonth: string,
  horizonMonths: number,
  job: JobDays,
): string[] {
  if (payPeriod !== "biweekly") return [];

  const results: string[] = [];
  const paid = (payday: Date) => {
    const day = utcDayOf(payday);
    return (
      (job.startDate === null || day >= job.startDate) &&
      (job.endDate === null || day <= job.endDate)
    );
  };

  const startYear = Number(fromMonth.slice(0, 4));
  const startMonthIndex = Number(fromMonth.slice(5, 7)) - 1;
  const startDate = new Date(Date.UTC(startYear, startMonthIndex, 1));
  const endDate = new Date(
    Date.UTC(startYear, startMonthIndex + horizonMonths, 1),
  );
  const endYear = endDate.getUTCFullYear();

  for (let year = startYear; year <= endYear; year++) {
    const jan1 = new Date(Date.UTC(year, 0, 1));
    const december31 = new Date(Date.UTC(year, 11, 31));

    let payday = alignPaydayOnOrAfter(anchorPayDate, jan1, 14);

    const counts = new Array(12).fill(0) as number[];
    while (payday <= december31) {
      if (paid(payday)) counts[payday.getUTCMonth()]!++;
      payday = new Date(payday.getTime() + 14 * MS_PER_DAY);
    }
    for (let m = 0; m < 12; m++) {
      if ((counts[m] ?? 0) >= 3) {
        const key = `${year}-${String(m + 1).padStart(2, "0")}-01`;
        const keyDate = new Date(Date.UTC(year, m, 1));
        if (keyDate >= startDate && keyDate < endDate) {
          results.push(key);
        }
      }
    }
  }
  return results;
}

/**
 * Whether a job's extra (3rd biweekly) paycheck stays regular income (Budget mode) rather than
 * routed per `rules`/`overrides`. No rules means Budget mode. Loosely typed so calculator code
 * never imports a schema file (CONTRIBUTING.md's pure-calculator rule).
 */
export function isExtraPaycheckBudgetMode(
  routing: { rules?: unknown[]; enabled?: boolean } | null | undefined,
): boolean {
  const rules = routing?.rules ?? [];
  return rules.length === 0 ? true : routing?.enabled === false;
}
