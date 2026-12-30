"use client";

/**
 * Actual vs where the plan expected the money by now, from the last finalized year. Shown
 * only while the plan's first year follows that year and someone still works in it.
 */
import { HelpTip } from "@/components/ui/help-tip";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import { planExpectedNow, yearFraction } from "@/lib/pure/retirement/plan-pace";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";

export function PlanPaceLine({
  actual,
  day,
  lastFinalized,
}: {
  actual: number;
  /** The day `actual` is from (YYYY-MM-DD). */
  day: string | null;
  lastFinalized: { year: number; balance: number } | null;
}) {
  const { data } = useDashboardProjection();
  const plan = data?.result?.projectionByYear[0];
  const saving = data?.result ? data.planYearSaving : null;
  if (
    !lastFinalized ||
    !day ||
    !plan ||
    !saving ||
    plan.year !== lastFinalized.year + 1 ||
    Number(day.slice(0, 4)) !== plan.year
  )
    return null;
  const expected = planExpectedNow({
    yearStartBalance: lastFinalized.balance,
    annualRate: plan.annualizedReturnRate,
    saving,
    fraction: yearFraction(day, plan.year),
  });
  const gap = actual - expected;
  return (
    <div className="text-caption text-muted flex flex-wrap justify-between gap-x-2">
      <span>
        Projected by now
        <HelpTip
          text={`What your retirement projection counted on for today. It starts from your ${lastFinalized.year} year-end balance of ${formatCurrency(lastFinalized.balance, 0)} and grows it at ${formatPercent(plan.annualizedReturnRate, 1)} a year for the part of ${plan.year} gone by. It adds that part of the ${formatCurrency(saving.yearly, 0)} a year you plan to contribute, employer money included${saving.until < 1 ? ", until you retire" : ""}. It uses today's active profiles for the whole year, so a profile switch, a raise or a job that starts or ends partway through isn't split. Ahead or behind can come from returns or from contributing more or less than the plan.`}
        />
      </span>
      <span className="whitespace-nowrap">
        {formatCurrency(expected, 0)} ·{" "}
        <span className={gainLossTextColor(gap, "good")}>
          {formatCurrency(Math.abs(gap), 0)} {gap >= 0 ? "ahead" : "behind"}
        </span>
      </span>
      <ViewNote text={VIEW_NOTES.plan} className="w-full" />
    </div>
  );
}
