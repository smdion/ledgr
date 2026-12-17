import {
  seriesSummary,
  type ShownValue,
} from "@/components/charts/chart-summary";
import { formatCurrency } from "@/lib/utils/format";
import { YEAR_READING_LABELS } from "@/lib/config/display-labels/retirement-projection";

/** The last year's balances, Simulation median and income, named as the chart names them. */
export function balanceSummary(
  points: readonly Record<string, number | string>[],
  segments: readonly { key: string; label: string }[],
) {
  const last = points.at(-1);
  const values: ShownValue[] = [];
  const add = (name: string, key: string, suffix = "") => {
    const v = last?.[key];
    if (typeof v === "number" && v > 0)
      values.push([name, `${formatCurrency(v)}${suffix}`]);
  };
  for (const s of segments) add(s.label, s.key);
  if (typeof last?.mc_p50 === "number")
    values.push([YEAR_READING_LABELS.simMedian, formatCurrency(last.mc_p50)]);
  add(YEAR_READING_LABELS.withdrawal, "_totalWithdrawal", "/yr");
  add("Social Security", "_ssIncome", "/yr");
  return seriesSummary(
    "Balance projection",
    points.map((p) => String(p.year)),
    values,
  );
}
