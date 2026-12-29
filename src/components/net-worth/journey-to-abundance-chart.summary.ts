import {
  seriesSummary,
  type ShownValue,
} from "@/components/charts/chart-summary";
import { formatCurrency } from "@/lib/utils/format";

type JourneyPoint = {
  year: number;
  age: number;
  netWorth: number;
  portfolio: number;
  /** Null in a year whose income isn't known. */
  avgWealth: number | null;
  prodigiousWealth: number | null;
};

/** The benchmark lines are named only when the chart draws them, up to its last year. */
export function journeySummary(
  points: readonly JourneyPoint[],
  byYear: boolean,
  hasIncome: boolean,
) {
  const last = points.at(-1);
  const values: ShownValue[] = [];
  if (
    last &&
    hasIncome &&
    last.avgWealth !== null &&
    last.prodigiousWealth !== null
  )
    values.push(
      ["Avg Wealth", formatCurrency(last.avgWealth)],
      ["Prodigious Wealth", formatCurrency(last.prodigiousWealth)],
    );
  if (last)
    values.push(
      ["Investments", formatCurrency(last.portfolio)],
      ["Net Worth", formatCurrency(last.netWorth)],
    );
  return seriesSummary(
    "Journey to abundance",
    points.map((p) => (byYear ? String(p.year) : `Age ${p.age}`)),
    values,
  );
}
