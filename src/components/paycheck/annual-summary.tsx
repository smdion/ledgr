"use client";

import { formatCurrency } from "@/lib/utils/format";
import { HelpTip } from "@/components/ui/help-tip";
import { PAYCHECK_TIPS } from "@/lib/config/display-labels/pay-help";
import { FieldRow } from "@/components/ui/field-row";
import { SectionHeader } from "./section-header";
import type { PaidChecks } from "@/lib/pure/household/income-by-view";
import type { ViewMode } from "./types";

/** The year's totals in the same row order as the pay stub. */
function TotalsPanel({
  title,
  totals,
  footnote,
}: {
  title: string;
  totals: PaidChecks;
  footnote: string;
}) {
  return (
    <div className="space-y-2">
      <SectionHeader>{title}</SectionHeader>
      <div className="bg-surface-sunken border-subtle space-y-1.5 rounded-lg border p-4 text-sm">
        <FieldRow label="Gross pay">
          <span className="font-medium">{formatCurrency(totals.gross)}</span>
        </FieldRow>
        <FieldRow
          label={<span className="text-muted">Before-tax deductions</span>}
        >
          <span className="text-muted">{formatCurrency(totals.preTax)}</span>
        </FieldRow>
        <FieldRow
          label={<span className="text-muted">Federal withholding</span>}
        >
          <span className="text-muted">{formatCurrency(totals.federal)}</span>
        </FieldRow>
        <FieldRow
          label={
            <span className="text-muted">
              Social Security + Medicare
              <HelpTip text={PAYCHECK_TIPS.ficaShare} />
            </span>
          }
        >
          <span className="text-muted">{formatCurrency(totals.fica)}</span>
        </FieldRow>
        <FieldRow
          label={<span className="text-muted">After-tax deductions</span>}
        >
          <span className="text-muted">{formatCurrency(totals.postTax)}</span>
        </FieldRow>
        <FieldRow
          label={<span className="font-semibold">Net pay</span>}
          className="border-strong border-t pt-1.5"
        >
          <span className="font-semibold text-green-700">
            {formatCurrency(totals.net)}
          </span>
        </FieldRow>
        <p className="text-caption text-faint">{footnote}</p>
      </div>
    </div>
  );
}

const TITLES: Record<ViewMode, string> = {
  projected: "Projected year",
  blended: "Year-end estimate",
  ytd: "Year to date",
};

/** The view's year over the person's jobs it counts, and the checks behind it. The bonus is on its
 *  own panel. */
export function AnnualSummary({
  years,
  mode,
}: {
  years: Record<ViewMode, PaidChecks>;
  mode: ViewMode;
}) {
  const checks = years[mode].checks.map(
    ({ salary, count }) =>
      `${count} ${count === 1 ? "check" : "checks"} at ${formatCurrency(salary)}`,
  );
  return (
    <TotalsPanel
      title={TITLES[mode]}
      totals={years[mode]}
      footnote={checks.join(" + ") || "0 checks"}
    />
  );
}
