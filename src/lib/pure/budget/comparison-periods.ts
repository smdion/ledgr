/**
 * The Expenses page's Year-over-Year Comparison periods: this month, quarter or year to date,
 * each against the same months a year before, from the household's day.
 */
import type { ComparisonPeriod } from "@/lib/config/display-labels/expenses-comparison";
import type { CalendarDate } from "@/lib/utils/calendar-date";

type Range = { start: CalendarDate; end: CalendarDate };

export type ComparisonPeriods = {
  period: ComparisonPeriod;
  year: number;
  /** The year compared with: the one before `year`. */
  priorYear: number;
  /** The month (1–12) of the day asked, and its quarter (1–4). */
  month: number;
  quarter: number;
  current: Range;
  prior: Range;
};

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();
const range = (year: number, from: number, to: number): Range => ({
  start: `${year}-${pad(from)}-01`,
  end: `${year}-${pad(to)}-${pad(lastDay(year, to))}`,
});

/** The period's whole months this year, and the same months a year before. */
export function comparisonPeriods(
  period: ComparisonPeriod,
  today: CalendarDate,
): ComparisonPeriods {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const quarter = Math.ceil(month / 3);
  const [from, to] =
    period === "month"
      ? [month, month]
      : period === "quarter"
        ? [(quarter - 1) * 3 + 1, quarter * 3]
        : [1, month];
  return {
    period,
    year,
    priorYear: year - 1,
    month,
    quarter,
    current: range(year, from, to),
    prior: range(year - 1, from, to),
  };
}
