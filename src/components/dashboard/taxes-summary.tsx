"use client";

/**
 * Household taxes for the selected view, on the Household Income card. Projected / year-end
 * use the household-level tax (the return's standard deduction, more for each person at 65; SS
 * capped per person); Actual YTD uses paycheck withholding so far.
 */
import { HelpTip } from "@/components/ui/help-tip";
import { DASHBOARD_TIPS } from "@/lib/config/display-labels/dashboard";
import {
  RETURN_NOT_COVERED,
  THIRD_ADULT_LEFT_OUT,
} from "@/lib/config/plan-exclusions";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { householdWithheldSoFar } from "@/lib/pure/paycheck/year-schedule";
import type { RouterOutputs } from "@/lib/trpc";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";

type PaycheckSummary = RouterOutputs["paycheck"]["computeSummary"];

export function TaxesSummary({
  data,
  viewMode,
}: {
  data: PaycheckSummary | undefined;
  viewMode: ViewMode;
}) {
  const isYtd = viewMode === "ytd";
  const isBlended = viewMode === "blended";
  const hasPaycheck = data?.people.some((d) => d.paycheck) ?? false;
  // Projected has its own tax, on its own pay and contributions; the year's real one is Year-end's.
  const householdTax =
    (viewMode === "projected" ? data?.projectedTax : data?.householdTax) ??
    null;
  const notCovered = data?.returnNotCovered ?? null;
  // What was withheld so far is each person's own, so YTD shows it on any household.
  if (notCovered && !isYtd)
    return (
      <p className="border-subtle text-faint mt-2 border-t pt-2 text-xs">
        {RETURN_NOT_COVERED[notCovered]}
      </p>
    );
  // The year's tax is set whenever anyone had pay this year, from a job that ended too;
  // Projected's when someone has a job today.
  if (!householdTax && (!isYtd || !hasPaycheck)) return null;

  // Projected and year-end: the household tax on the view's income (one
  // standard deduction, FICA per person, Additional Medicare on the household).
  // YTD: every job's paycheck withholding so far.
  const withheld = householdWithheldSoFar(data?.people ?? []);
  const totalFederal = isYtd ? withheld.federal : householdTax!.federalTax;
  const totalFica = isYtd
    ? withheld.fica
    : householdTax!.ficaSS + householdTax!.ficaMedicare;

  return (
    <div className="border-subtle mt-2 border-t pt-2 text-xs">
      <div className="flex justify-between">
        <span className="text-muted">
          Taxes{" "}
          {isYtd ? "withheld YTD" : isBlended ? "(year-end est.)" : "(annual)"}
        </span>
        <span className="text-primary font-medium">
          {formatCurrency(totalFederal + totalFica)}
        </span>
      </div>
      <div className="text-faint mt-0.5 flex flex-wrap justify-between gap-x-2">
        <span>
          {isYtd ? "Federal W/H" : "Federal"} {formatCurrency(totalFederal)} ·
          FICA {formatCurrency(totalFica)}
        </span>
        {householdTax && (
          <span className="inline-flex items-center gap-1">
            {formatPercent(householdTax.effectiveRate, 1)} effective
            <HelpTip text={DASHBOARD_TIPS.effectiveRate} />·{" "}
            {formatPercent(householdTax.marginalRate, 1)} marginal
            <HelpTip text={DASHBOARD_TIPS.marginalRate} />
          </span>
        )}
      </div>
      {data?.thirdAdultLeftOut && !isYtd && (
        <p className="text-faint mt-0.5">{THIRD_ADULT_LEFT_OUT}</p>
      )}
    </div>
  );
}
