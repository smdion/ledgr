"use client";

/** Small shared renderer used by the portfolio Account Balance Overview —
 *  label/amount rows with a total and optional percentage of total. */

import type { ReactNode } from "react";
import { SectionHeading } from "@/components/ui/section-heading";
import { formatCurrency, formatPercent } from "@/lib/utils/format";

export function SummaryTable({
  title,
  tip,
  rows,
  total,
  showPercent = false,
}: {
  title: string;
  /** A "?" after the title. */
  tip?: ReactNode;
  rows: { label: string; amount: number }[];
  total: number;
  showPercent?: boolean;
}) {
  return (
    <div>
      <SectionHeading className="mb-2">
        {title}
        {tip}
      </SectionHeading>
      <div className="space-y-1">
        {rows.map((r) => (
          <div key={r.label} className="flex items-baseline justify-between">
            <span className="text-muted text-xs">{r.label}</span>
            <span className="text-primary text-xs font-medium tabular-nums">
              {formatCurrency(r.amount)}
              {showPercent && total > 0 && (
                <span className="text-faint ml-1">
                  {/* lint-violation-ok: guarded by total > 0 above */}(
                  {formatPercent(r.amount / total, 1)})
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex items-baseline justify-between border-t pt-1.5">
        <span className="text-secondary text-xs font-semibold">Total</span>
        <span className="text-primary text-xs font-bold tabular-nums">
          {formatCurrency(total)}
        </span>
      </div>
    </div>
  );
}
